#import <Foundation/Foundation.h>
@class RTCPeerConnectionFactory;

NS_ASSUME_NONNULL_BEGIN
/// A call-local audio device. An empty UID follows the system default on this queue only.
@interface OvateoCallAudio : NSObject
+ (NSDictionary<NSString *, NSString *> *)inputNames;
- (RTCPeerConnectionFactory *)makeFactory;
- (BOOL)selectInput:(NSString *)uid;
- (BOOL)enableCapture:(BOOL)enabled;
@property(nonatomic, readonly, copy) NSString *selectedInput;
@property(nonatomic, readonly) BOOL isInitialized;
@property(nonatomic, readonly) BOOL isCapturing;
@end
NS_ASSUME_NONNULL_END
