package main

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"image"
	"image/jpeg"
	"io"
	"sync"
	"time"

	"github.com/kbinani/screenshot"
	"github.com/pion/mediadevices/pkg/codec"
	"github.com/pion/mediadevices/pkg/codec/vpx"
	"github.com/pion/mediadevices/pkg/io/video"
	"github.com/pion/mediadevices/pkg/prop"
	"github.com/pion/rtcp"
	"github.com/pion/rtp/codecs"
	"github.com/pion/webrtc/v4"
	"github.com/pion/webrtc/v4/pkg/media"
	"github.com/pion/webrtc/v4/pkg/media/samplebuilder"
	"golang.org/x/image/draw"
)

const interval = time.Second / 12

var monitors []image.Rectangle

func displays() []string {
	var labels []string
	for i := 0; i < screenshot.NumActiveDisplays(); i++ {
		rect := screenshot.GetDisplayBounds(i)
		monitors = append(monitors, rect)
		labels = append(labels, fmt.Sprintf("Bildschirm %d · %d × %d", i+1, rect.Dx(), rect.Dy()))
	}
	return labels
}
func screenReader(id int) (video.Reader, func(), error) {
	if id < 0 || id >= len(monitors) || monitors[id].Empty() {
		return nil, nil, io.EOF
	}
	return video.ReaderFunc(func() (image.Image, func(), error) {
		if id >= screenshot.NumActiveDisplays() || screenshot.GetDisplayBounds(id) != monitors[id] {
			return nil, nil, io.EOF
		}
		img, err := screenshot.CaptureRect(monitors[id])
		return img, func() {}, err
	}), func() {}, nil
}
func resized(src image.Image, w, h int) image.Image {
	b := src.Bounds()
	if b.Dx() == w && b.Dy() == h {
		return src
	}
	width := min(w, h*b.Dx()/b.Dy())
	height := min(h, w*b.Dy()/b.Dx())
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	target := image.Rect(0, 0, width, height).Add(image.Pt((w-width)/2, (h-height)/2))
	draw.ApproxBiLinear.Scale(dst, target, src, b, draw.Src, nil)
	return dst
}
func frame(img image.Image, who, session string) {
	var buf bytes.Buffer
	if img.Bounds().Dx() > 1280 || img.Bounds().Dy() > 960 {
		img = resized(img, 1280, 720)
	}
	if jpeg.Encode(&buf, img, &jpeg.Options{Quality: 76}) == nil {
		emit(packet{"type": "frame", "who": who, "session": session, "jpeg": buf.Bytes()})
	}
}
func encoderFor(reader video.Reader, w, h int) (codec.ReadCloser, error) {
	params, err := vpx.NewVP8Params()
	if err != nil {
		return nil, err
	}
	params.BitRate = 900000
	params.KeyFrameInterval = 24
	params.CPUUsed = 8
	var size prop.Media
	size.Width = w
	size.Height = h
	size.FrameRate = 12
	return params.BuildVideoEncoder(reader, size)
}
func (d *devices) picture(source string, display int, track *webrtc.TrackLocalStaticSample) {
	if d.stopVideo != nil {
		d.stopVideo()
		d.stopVideo = nil
	}
	if source == "off" {
		return
	}
	var input video.Reader
	var cleanup func()
	var err error
	w, h := 640, 480
	if source == "camera" {
		input, cleanup, err = cameraReader()
	} else {
		input, cleanup, err = screenReader(display)
		w, h = 1280, 720
	}
	fail := func() {
		emit(packet{"type": "video", "enabled": false})
		fault("Keine Aufnahme möglich. Prüfe die Quelle und die Windows-Berechtigungen.")
	}
	if err != nil {
		fail()
		return
	}
	release := sync.OnceFunc(cleanup)
	done := make(chan struct{})
	stopped := make(chan struct{})
	d.stopVideo = func() { close(done); release(); <-stopped }
	go func() {
		defer close(stopped)
		defer release()
		encoder, err := encoderFor(video.ReaderFunc(func() (image.Image, func(), error) {
			img, free, err := input.Read()
			if err != nil {
				return nil, nil, err
			}
			if img == nil || img.Bounds().Empty() {
				free()
				return nil, nil, io.EOF
			}
			img = resized(img, w, h)
			frame(img, "self", "")
			return img, free, nil
		}), w, h)
		if err != nil {
			fail()
			return
		}
		defer encoder.Close()
		timer := time.NewTicker(interval)
		defer timer.Stop()
		for {
			select {
			case <-done:
				return
			case <-timer.C:
			}
			encoded, free, err := encoder.Read()
			select {
			case <-done:
				if free != nil {
					free()
				}
				return
			default:
			}
			if err != nil {
				fail()
				return
			}
			if len(encoded) > 0 {
				_ = track.WriteSample(media.Sample{Data: encoded, Duration: interval})
			}
			free()
		}
	}()
}
func permitted(data []byte) bool {
	if len(data) < 3 || len(data) > 1024*1024 {
		return false
	}
	if data[0]&1 != 0 {
		return true
	}
	if len(data) < 10 {
		return false
	}
	w := int(binary.LittleEndian.Uint16(data[6:8]) & 16383)
	h := int(binary.LittleEndian.Uint16(data[8:10]) & 16383)
	return w > 0 && h > 0 && w*h <= 4096*2160
}
func receiveVideo(pc *webrtc.PeerConnection, track *webrtc.TrackRemote, who, session string) {
	var buf bytes.Reader
	decoder, err := vpx.NewDecoder(&buf, prop.Media{})
	if err != nil {
		fault("Video konnte nicht geöffnet werden.")
		return
	}
	defer decoder.Close()
	builder := samplebuilder.New(64, &codecs.VP8Packet{}, 90000)
	var lastFrame, lastRequest time.Time
	for {
		rtp, _, err := track.ReadRTP()
		if err != nil {
			return
		}
		builder.Push(rtp)
		for s := builder.Pop(); s != nil; s = builder.Pop() {
			if !permitted(s.Data) {
				continue
			}
			buf.Reset(s.Data)
			img, free, err := decoder.Read()
			if err != nil {
				if time.Since(lastRequest) > time.Second {
					lastRequest = time.Now()
					_ = pc.WriteRTCP([]rtcp.Packet{&rtcp.PictureLossIndication{MediaSSRC: uint32(track.SSRC())}})
				}
				continue
			}
			if time.Since(lastFrame) > 75*time.Millisecond {
				lastFrame = time.Now()
				frame(img, who, session)
			}
			free()
		}
	}
}

func checkVideo() bool {
	img := image.NewRGBA(image.Rect(0, 0, 320, 240))
	encoder, err := encoderFor(video.ReaderFunc(func() (image.Image, func(), error) { return img, func() {}, nil }), 320, 240)
	if err != nil {
		return false
	}
	defer encoder.Close()
	encoded, release, err := encoder.Read()
	if err != nil {
		return false
	}
	defer release()
	if !permitted(encoded) {
		return false
	}
	decoder, err := vpx.NewDecoder(bytes.NewReader(encoded), prop.Media{})
	if err != nil {
		return false
	}
	defer decoder.Close()
	frame, free, err := decoder.Read()
	if err != nil {
		return false
	}
	defer free()
	return frame.Bounds() == img.Bounds()
}
