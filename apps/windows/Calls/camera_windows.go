package main

import (
	"errors"
	"github.com/pion/mediadevices"
	_ "github.com/pion/mediadevices/pkg/driver/camera"
	"github.com/pion/mediadevices/pkg/io/video"
	"github.com/pion/mediadevices/pkg/prop"
)

func cameraReader() (video.Reader, func(), error) {
	stream, err := mediadevices.GetUserMedia(mediadevices.MediaStreamConstraints{
		Video: func(c *mediadevices.MediaTrackConstraints) {
			c.Width = prop.Int(640)
			c.Height = prop.Int(480)
			c.FrameRate = prop.Float(20)
		},
	})
	if err != nil {
		return nil, nil, err
	}
	for _, t := range stream.GetVideoTracks() {
		if v, ok := t.(*mediadevices.VideoTrack); ok {
			return v.NewReader(false), func() { v.Close() }, nil
		}
		t.Close()
	}
	return nil, nil, errors.New("camera")
}
