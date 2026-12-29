package main

/*
#cgo pkg-config: opus
#include <opus/opus.h>
*/
import "C"

import (
	"sync"
	"time"
	"unsafe"

	"github.com/gen2brain/malgo"
	"github.com/pion/webrtc/v4"
	"github.com/pion/webrtc/v4/pkg/media"
)

var audioContext = sync.OnceValue(func() *malgo.AllocatedContext {
	ctx, _ := malgo.InitContext(nil, malgo.ContextConfig{}, nil)
	return ctx
})

func device(kind malgo.DeviceType, callback func([]byte, []byte, uint32)) *malgo.Device {
	ctx := audioContext()
	if ctx == nil {
		return nil
	}
	config := malgo.DefaultDeviceConfig(kind)
	config.Capture.Format = malgo.FormatS16
	config.Playback.Format = malgo.FormatS16
	config.Capture.Channels = 1
	config.Playback.Channels = 1
	config.SampleRate = 48000
	config.PeriodSizeInMilliseconds = 20
	d, err := malgo.InitDevice(ctx.Context, config, malgo.DeviceCallbacks{Data: callback})
	if err != nil {
		return nil
	}
	if d.Start() != nil {
		d.Uninit()
		return nil
	}
	return d
}

type devices struct {
	stopVoice func()
	stopVideo func()
}

func (d *devices) microphone(active bool, track *webrtc.TrackLocalStaticSample) {
	if d.stopVoice != nil {
		d.stopVoice()
		d.stopVoice = nil
	}
	if !active {
		return
	}
	var code C.int
	encoder := C.opus_encoder_create(48000, 1, C.OPUS_APPLICATION_VOIP, &code)
	if encoder == nil {
		fault("Mikrofon konnte nicht initialisiert werden.")
		return
	}
	var samples []byte
	blocks := make(chan []byte, 4)
	input := device(malgo.Capture, func(_ []byte, pcm []byte, _ uint32) {
		samples = append(samples, pcm...)
		for len(samples) >= 1920 {
			select {
			case blocks <- append([]byte(nil), samples[:1920]...):
			default:
			}
			samples = samples[1920:]
		}
	})
	if input == nil {
		C.opus_encoder_destroy(encoder)
		emit(packet{"type": "mic", "enabled": false})
		fault("Kein Mikrofon verfügbar. Prüfe die Windows-Datenschutzeinstellungen.")
		return
	}
	done := make(chan struct{})
	d.stopVoice = func() { close(done); input.Uninit() }
	go func() {
		defer C.opus_encoder_destroy(encoder)
		encoded := make([]byte, 1500)
		for {
			select {
			case <-done:
				return
			case pcm := <-blocks:
				n := C.opus_encode(encoder, (*C.opus_int16)(unsafe.Pointer(&pcm[0])), 960, (*C.uchar)(&encoded[0]), C.opus_int32(len(encoded)))
				if n > 0 {
					_ = track.WriteSample(media.Sample{Data: encoded[:n], Duration: 20 * time.Millisecond})
				}
			}
		}
	}()
}
func play(track *webrtc.TrackRemote) {
	var code C.int
	decoder := C.opus_decoder_create(48000, 1, &code)
	if decoder == nil {
		return
	}
	defer C.opus_decoder_destroy(decoder)
	var lock sync.Mutex
	var queue []byte
	playback := device(malgo.Playback, func(out []byte, _ []byte, _ uint32) {
		clear(out)
		lock.Lock()
		queue = queue[copy(out, queue):]
		lock.Unlock()
	})
	if playback == nil {
		fault("Kein Lautsprecher verfügbar.")
		return
	}
	defer playback.Uninit()
	samples := make([]byte, 5760*2)
	for {
		packet, _, err := track.ReadRTP()
		if err != nil {
			return
		}
		if len(packet.Payload) == 0 {
			continue
		}
		n := C.opus_decode(decoder, (*C.uchar)(&packet.Payload[0]), C.opus_int32(len(packet.Payload)), (*C.opus_int16)(unsafe.Pointer(&samples[0])), 5760, 0)
		if n > 0 {
			lock.Lock()
			if len(queue) > 19200 {
				queue = nil
			}
			queue = append(queue, samples[:n*2]...)
			lock.Unlock()
		}
	}
}

// Exercise the same audio library as a call without opening capture or playback devices.
func checkAudio() bool {
	var code C.int
	encoder := C.opus_encoder_create(48000, 1, C.OPUS_APPLICATION_VOIP, &code)
	if encoder == nil {
		return false
	}
	defer C.opus_encoder_destroy(encoder)
	decoder := C.opus_decoder_create(48000, 1, &code)
	if decoder == nil {
		return false
	}
	defer C.opus_decoder_destroy(decoder)
	var pcm [960]C.opus_int16
	var data [1500]C.uchar
	for i := range pcm {
		pcm[i] = C.opus_int16((i%120 - 60) * 100)
	}
	n := C.opus_encode(encoder, &pcm[0], 960, &data[0], 1500)
	return n > 0 && C.opus_decode(decoder, &data[0], n, &pcm[0], 960, 0) == 960
}
