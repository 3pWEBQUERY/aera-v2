package main

import (
	"bytes"
	"image"
	"image/color"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/pion/mediadevices/pkg/codec/vpx"
	"github.com/pion/mediadevices/pkg/io/video"
	"github.com/pion/mediadevices/pkg/prop"
	"github.com/pion/rtp/codecs"
	"github.com/pion/webrtc/v4"
	"github.com/pion/webrtc/v4/pkg/media"
	"github.com/pion/webrtc/v4/pkg/media/samplebuilder"
)

func TestRoles(t *testing.T) {
	a, b := uuid.NewString(), uuid.NewString()
	if !offers("creator", "fan", false) || offers("fan", "creator", false) || offers(a, b, true) == offers(b, a, true) || offers("creator", "other", true) || offers(a, a, true) || offers(a, "creator", true) {
		t.Fatal("unexpected roles")
	}
	if permitted([]byte{0, 0, 0}) || permitted([]byte{0, 0, 0, 0, 0, 0, 255, 255, 255, 255}) {
		t.Fatal("invalid VP8 accepted")
	}
}
func TestLocalVideo(t *testing.T) {
	create := func(me, other string) (*room, *webrtc.PeerConnection) {
		r, err := newRoom(command{Me: me})
		if err != nil {
			t.Fatal(err)
		}
		p, err := r.connect(event{From: other, Session: uuid.NewString()})
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { p.pc.Close() })
		return r, p.pc
	}
	creator, left := create("creator", "fan")
	_, right := create("fan", "creator")
	received := make(chan []byte, 1)
	right.OnTrack(func(track *webrtc.TrackRemote, _ *webrtc.RTPReceiver) {
		builder := samplebuilder.New(64, &codecs.VP8Packet{}, 90000)
		for {
			rtp, _, err := track.ReadRTP()
			if err != nil {
				return
			}
			builder.Push(rtp)
			if sample := builder.Pop(); sample != nil {
				received <- sample.Data
				return
			}
		}
	})
	exchange := func(from, to *webrtc.PeerConnection, d webrtc.SessionDescription, err error) {
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(d.SDP, "VP8/90000") || !strings.Contains(d.SDP, "opus/48000") || strings.Contains(d.SDP, "H264") {
			t.Fatal("wrong codecs")
		}
		gathering := webrtc.GatheringCompletePromise(from)
		if err = from.SetLocalDescription(d); err != nil {
			t.Fatal(err)
		}
		select {
		case <-gathering:
		case <-time.After(5 * time.Second):
			t.Fatal("gathering timed out")
		}
		if err = to.SetRemoteDescription(*from.LocalDescription()); err != nil {
			t.Fatal(err)
		}
	}
	offer, err := left.CreateOffer(nil)
	exchange(left, right, offer, err)
	answer, err := right.CreateAnswer(nil)
	exchange(right, left, answer, err)
	img := image.NewRGBA(image.Rect(0, 0, 320, 240))
	for i := 0; i < 200; i++ {
		img.SetRGBA(i, i, color.RGBA{R: 255, A: 255})
	}
	encoder, err := encoderFor(video.ReaderFunc(func() (image.Image, func(), error) { return img, func() {}, nil }), 320, 240)
	if err != nil {
		t.Fatal(err)
	}
	defer encoder.Close()
	encoded, release, err := encoder.Read()
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	tick := time.NewTicker(interval)
	defer tick.Stop()
	timeout := time.After(8 * time.Second)
	for {
		select {
		case <-timeout:
			t.Fatal("no video")
		case <-tick.C:
			if err := creator.video.WriteSample(media.Sample{Data: encoded, Duration: interval}); err != nil {
				t.Fatal(err)
			}
		case data := <-received:
			if !permitted(data) {
				t.Fatal("invalid frame")
			}
			decoder, err := vpx.NewDecoder(bytes.NewReader(data), prop.Media{})
			if err != nil {
				t.Fatal(err)
			}
			defer decoder.Close()
			decoded, free, err := decoder.Read()
			if err != nil {
				t.Fatal(err)
			}
			defer free()
			if decoded.Bounds() != img.Bounds() {
				t.Fatal("wrong dimensions")
			}
			return
		}
	}
}

func TestDiagnostics(t *testing.T) {
	if !checkAudio() || !checkVideo() {
		t.Fatal("native codecs")
	}
}
