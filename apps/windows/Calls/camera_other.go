//go:build !windows

package main

import (
	"errors"
	"github.com/pion/mediadevices/pkg/io/video"
)

func cameraReader() (video.Reader, func(), error) {
	return nil, nil, errors.New("camera requires Windows")
}
