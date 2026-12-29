#import "MacCallAudio.h"
#import <AudioToolbox/AudioToolbox.h>
#import <AVFoundation/AVFoundation.h>
#import <CoreAudio/CoreAudio.h>
#import <WebRTC/WebRTC.h>

// RTCPeerConnectionFactory.h in WebRTC 159 publicly accepts id<RTCAudioDevice>.
// The macOS slice forward-declares that protocol. These are the PCM callback
// types of the same package's public RTCAudioDevice.h, isolated to this file.
typedef OSStatus (^OutputBlock)(AudioUnitRenderActionFlags *, const AudioTimeStamp *, NSInteger, UInt32, AudioBufferList *);
typedef OSStatus (^RenderBlock)(AudioUnitRenderActionFlags *, const AudioTimeStamp *, NSInteger, UInt32, AudioBufferList *, void *);
typedef OSStatus (^InputBlock)(AudioUnitRenderActionFlags *, const AudioTimeStamp *, NSInteger, UInt32, const AudioBufferList *, void *, RenderBlock);
@protocol CallAudioDelegate <NSObject>
@property(readonly) InputBlock deliverRecordedData;
@property(readonly) OutputBlock getPlayoutData;
- (void)dispatchSync:(dispatch_block_t)action;
- (void)notifyAudioInputInterrupted;
- (void)notifyAudioOutputInterrupted;
@end

static const UInt32 Frames = 480;
static const UInt32 Bytes = Frames * sizeof(int16_t);
static const AudioStreamBasicDescription Format = {
    .mSampleRate = 48000, .mFormatID = kAudioFormatLinearPCM,
    .mFormatFlags = kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked | kAudioFormatFlagsNativeEndian,
    .mFramesPerPacket = 1, .mChannelsPerFrame = 1, .mBitsPerChannel = 16,
    .mBytesPerFrame = 2, .mBytesPerPacket = 2
};

static NSString *deviceString(AudioDeviceID device, AudioObjectPropertySelector selector) {
    AudioObjectPropertyAddress key = {selector, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
    CFStringRef text = NULL;
    UInt32 size = sizeof(text);
    if (AudioObjectGetPropertyData(device, &key, 0, NULL, &size, &text) != noErr) return nil;
    return CFBridgingRelease(text);
}

@implementation OvateoCallAudio {
    id<CallAudioDelegate> _driver;
    InputBlock _deliver;
    OutputBlock _play;
    AudioQueueRef _input;
    AudioQueueRef _output;
    BOOL _recordRequested;
    BOOL _enabled;
    BOOL _playoutInitialized;
    BOOL _recordingInitialized;
    UInt64 _samples;
    NSString *_selectedInput;
}

+ (NSDictionary<NSString *,NSString *> *)inputNames {
    AudioObjectPropertyAddress key = {kAudioHardwarePropertyDevices,kAudioObjectPropertyScopeGlobal,kAudioObjectPropertyElementMain};
    UInt32 bytes = 0;
    if (AudioObjectGetPropertyDataSize(kAudioObjectSystemObject,&key,0,NULL,&bytes) != noErr || !bytes) return @{};
    NSMutableData *buffer = [NSMutableData dataWithLength:bytes];
    if (AudioObjectGetPropertyData(kAudioObjectSystemObject,&key,0,NULL,&bytes,buffer.mutableBytes) != noErr) return @{};
    AudioDeviceID *devices = buffer.mutableBytes;
    NSMutableDictionary *names = [NSMutableDictionary dictionary];
    for (UInt32 i = 0; i < bytes / sizeof(AudioDeviceID); i++) {
        AudioObjectPropertyAddress streams = {kAudioDevicePropertyStreams,kAudioObjectPropertyScopeInput,kAudioObjectPropertyElementMain};
        UInt32 size = 0;
        if (AudioObjectGetPropertyDataSize(devices[i], &streams,0,NULL,&size) != noErr || !size) continue;
        NSString *uid = deviceString(devices[i], kAudioDevicePropertyDeviceUID);
        NSString *name = deviceString(devices[i], kAudioObjectPropertyName);
        if (uid.length && name.length) names[uid] = name;
    }
    return names;
}

- (RTCPeerConnectionFactory *)makeFactory {
    return [[RTCPeerConnectionFactory alloc] initWithEncoderFactory:[RTCDefaultVideoEncoderFactory new]
        decoderFactory:[RTCDefaultVideoDecoderFactory new] audioDevice:(id<RTCAudioDevice>)self];
}

- (NSString *)selectedInput { return _selectedInput ?: @""; }
- (BOOL)isCapturing { return _input != NULL; }
- (BOOL)isInitialized { return _driver != nil; }
- (BOOL)isPlaying { return _output != NULL; }
- (BOOL)isRecording { return _recordRequested; }
- (BOOL)isPlayoutInitialized { return _playoutInitialized; }
- (BOOL)isRecordingInitialized { return _recordingInitialized; }
- (BOOL)initializePlayout { _playoutInitialized = YES; return YES; }
- (BOOL)initializeRecording { _recordingInitialized = YES; return YES; }
- (double)deviceInputSampleRate { return Format.mSampleRate; }
- (double)deviceOutputSampleRate { return Format.mSampleRate; }
- (NSInteger)inputNumberOfChannels { return 1; }
- (NSInteger)outputNumberOfChannels { return 1; }
- (NSTimeInterval)inputIOBufferDuration { return Frames / Format.mSampleRate; }
- (NSTimeInterval)outputIOBufferDuration { return Frames / Format.mSampleRate; }
- (NSTimeInterval)inputLatency { return 0.01; }
- (NSTimeInterval)outputLatency { return 0.03; }

- (BOOL)initializeWithDelegate:(id<CallAudioDelegate>)delegate {
    _driver = delegate;
    _deliver = [delegate.deliverRecordedData copy];
    _play = [delegate.getPlayoutData copy];
    return _deliver != nil && _play != nil;
}

static void capture(void *ctx, AudioQueueRef queue, AudioQueueBufferRef frame, const AudioTimeStamp *time,
                    UInt32 count, const AudioStreamPacketDescription *packets) {
    OvateoCallAudio *device = (__bridge OvateoCallAudio *)ctx;
    AudioUnitRenderActionFlags flags = 0;
    AudioBufferList pcm = {1, {{1, frame->mAudioDataByteSize, frame->mAudioData}}};
    if (frame->mAudioDataByteSize > 0)
        device->_deliver(&flags, time, 1, frame->mAudioDataByteSize / 2, &pcm, NULL, nil);
    AudioQueueEnqueueBuffer(queue, frame, 0, NULL);
}

static void playout(void *ctx, AudioQueueRef queue, AudioQueueBufferRef frame) {
    OvateoCallAudio *device = (__bridge OvateoCallAudio *)ctx;
    AudioTimeStamp time = {.mSampleTime = device->_samples, .mFlags = kAudioTimeStampSampleTimeValid};
    device->_samples += Frames;
    AudioUnitRenderActionFlags flags = 0;
    AudioBufferList pcm = {1, {{1, Bytes, frame->mAudioData}}};
    if (device->_play(&flags, &time, 0, Frames, &pcm) != noErr) memset(frame->mAudioData, 0, Bytes);
    frame->mAudioDataByteSize = Bytes;
    AudioQueueEnqueueBuffer(queue, frame, 0, NULL);
}

static void closeQueue(AudioQueueRef *queue) {
    if (*queue == NULL) return;
    AudioQueueStop(*queue, true);
    AudioQueueDispose(*queue, true);
    *queue = NULL;
}

- (BOOL)startQueue:(BOOL)record {
    AudioQueueRef *queue = record ? &_input : &_output;
    if (*queue) return YES;
    if (!_driver) return NO;
    if (record && [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio] != AVAuthorizationStatusAuthorized) return NO;
    void *context = (__bridge void *)self;
    OSStatus result = record
        ? AudioQueueNewInput(&Format, capture, context, NULL, NULL, 0, queue)
        : AudioQueueNewOutput(&Format, playout, context, NULL, NULL, 0, queue);
    if (result == noErr && record && _selectedInput.length) {
        // This sets only our input queue. Never write a Core Audio hardware default.
        CFStringRef uid = (__bridge CFStringRef)_selectedInput;
        result = AudioQueueSetProperty(*queue,kAudioQueueProperty_CurrentDevice,&uid,sizeof(uid));
    }
    for (int i = 0; result == noErr && i < 3; i++) {
        AudioQueueBufferRef frame = NULL;
        result = AudioQueueAllocateBuffer(*queue,Bytes,&frame);
        if (result != noErr) break;
        if (!record) {
            frame->mAudioDataByteSize = Bytes;
            memset(frame->mAudioData,0,Bytes);
        }
        result = AudioQueueEnqueueBuffer(*queue,frame,0,NULL);
    }
    if (result == noErr) result = AudioQueueStart(*queue,NULL);
    if (result != noErr) closeQueue(queue);
    return result == noErr;
}

- (BOOL)startPlayout { return [self startQueue:NO]; }
- (BOOL)stopPlayout {
    closeQueue(&_output);
    _playoutInitialized = NO;
    return YES;
}
- (BOOL)startRecording {
    _recordRequested = YES;
    return !_enabled || [self startQueue:YES];
}
- (BOOL)stopRecording {
    _recordRequested = NO;
    closeQueue(&_input);
    _recordingInitialized = NO;
    return YES;
}
- (BOOL)terminateDevice {
    [self stopRecording];
    [self stopPlayout];
    _driver = nil;
    _deliver = nil;
    _play = nil;
    return YES;
}

- (BOOL)enableCapture:(BOOL)enabled {
    __block BOOL ok = YES;
    void (^change)(void) = ^{
        self->_enabled = enabled;
        if (!enabled && self->_input) {
            closeQueue(&self->_input);
            [self->_driver notifyAudioInputInterrupted];
        } else if (enabled && self->_recordRequested) {
            ok = [self startQueue:YES];
        }
    };
    id<CallAudioDelegate> driver = _driver;
    if (driver) [driver dispatchSync:change]; else change();
    return ok;
}
- (BOOL)selectInput:(NSString *)uid {
    if (uid.length && ![OvateoCallAudio inputNames][uid]) return NO;
    __block BOOL ok = YES;
    void (^change)(void) = ^{
        if ([self.selectedInput isEqualToString:uid]) return;
        NSString *previous = self->_selectedInput;
        BOOL running = self->_input != NULL;
        if (running) {
            closeQueue(&self->_input);
            [self->_driver notifyAudioInputInterrupted];
        }
        self->_selectedInput = [uid copy];
        if (running && ![self startQueue:YES]) {
            self->_selectedInput = previous;
            [self startQueue:YES];
            ok = NO;
        }
    };
    id<CallAudioDelegate> driver = _driver;
    if (driver) [driver dispatchSync:change]; else change();
    return ok;
}

- (void)dealloc {
    closeQueue(&_input);
    closeQueue(&_output);
}
@end
