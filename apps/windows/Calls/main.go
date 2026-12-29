// Ovateo's media process only receives room signalling and temporary ICE
// credentials over its private stdio pipes. The account session stays in WPF.
package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"os"
	"sync"

	"github.com/google/uuid"
	"github.com/pion/webrtc/v4"
)

type packet = map[string]any
type event struct {
	Kind, From, Session, Name, Person string
	Data                              json.RawMessage
}
type command struct {
	Op      string
	Me      string
	Group   bool
	Servers []webrtc.ICEServer
	Event   event
	Enabled bool
	Display int
}
type peer struct {
	pc      *webrtc.PeerConnection
	session string
	queued  []webrtc.ICECandidateInit
}
type room struct {
	me           string
	group        bool
	config       webrtc.Configuration
	peers        map[string]*peer
	voice, video *webrtc.TrackLocalStaticSample
	devices      devices
}

var output sync.Mutex

func emit(value packet) {
	output.Lock()
	defer output.Unlock()
	if err := json.NewEncoder(os.Stdout).Encode(value); err != nil {
		os.Exit(0)
	}
}
func fault(detail string) { emit(packet{"type": "error", "text": detail}) }
func valid(id string, group bool) bool {
	if id == "creator" {
		return true
	}
	if !group {
		return id == "fan"
	}
	return len(id) == 36 && uuid.Validate(id) == nil
}
func offers(me, who string, group bool) bool {
	return me != who && valid(me, group) && valid(who, group) && (me == "creator" || group && who != "creator" && me < who)
}
func signal(who, kind string, data any) {
	message := packet{"type": "signal", "to": who, "kind": kind}
	if data != nil {
		message["data"] = data
	}
	emit(message)
}
func newRoom(c command) (*room, error) {
	if !valid(c.Me, c.Group) {
		return nil, errors.New("role")
	}
	r := &room{me: c.Me, group: c.Group, peers: make(map[string]*peer)}
	r.config.ICEServers = c.Servers
	if len(c.Servers) > 0 {
		r.config.ICETransportPolicy = webrtc.ICETransportPolicyRelay
	}
	var err error
	r.voice, err = webrtc.NewTrackLocalStaticSample(webrtc.RTPCodecCapability{MimeType: webrtc.MimeTypeOpus, ClockRate: 48000, Channels: 2}, "voice", "ovateo")
	if err != nil {
		return nil, err
	}
	r.video, err = webrtc.NewTrackLocalStaticSample(webrtc.RTPCodecCapability{MimeType: webrtc.MimeTypeVP8, ClockRate: 90000}, "video", "ovateo")
	return r, err
}
func (r *room) remove(id string) {
	if p := r.peers[id]; p != nil {
		delete(r.peers, id)
		p.pc.Close()
		emit(packet{"type": "leave", "who": id})
	}
}
func (r *room) connect(e event) (*peer, error) {
	pc, err := webrtc.NewPeerConnection(r.config)
	if err != nil {
		return nil, err
	}
	p := &peer{pc: pc, session: e.Session}
	who := e.From
	for _, track := range []*webrtc.TrackLocalStaticSample{r.voice, r.video} {
		sender, err := pc.AddTrack(track)
		if err != nil {
			pc.Close()
			return nil, err
		}
		go func() {
			for {
				if _, _, err := sender.ReadRTCP(); err != nil {
					return
				}
			}
		}()
	}
	// Limit negotiation to codecs actually handled by our media pipeline.
	for _, t := range pc.GetTransceivers() {
		codecs := t.Sender().GetParameters().Codecs
		selected := []webrtc.RTPCodecParameters{}
		for _, c := range codecs {
			if c.MimeType == webrtc.MimeTypeVP8 || c.MimeType == webrtc.MimeTypeOpus {
				selected = append(selected, c)
			}
		}
		if len(selected) == 0 || t.SetCodecPreferences(selected) != nil {
			pc.Close()
			return nil, errors.New("codec")
		}
	}
	pc.OnTrack(func(track *webrtc.TrackRemote, _ *webrtc.RTPReceiver) {
		switch track.Codec().MimeType {
		case webrtc.MimeTypeOpus:
			play(track)
		case webrtc.MimeTypeVP8:
			receiveVideo(pc, track, who, e.Session)
		}
	})
	pc.OnICECandidate(func(c *webrtc.ICECandidate) {
		if c != nil {
			ice := c.ToJSON()
			signal(who, "candidate", packet{"candidate": ice.Candidate, "sdpMid": ice.SDPMid, "sdpMLineIndex": ice.SDPMLineIndex})
		}
	})
	pc.OnConnectionStateChange(func(s webrtc.PeerConnectionState) {
		emit(packet{"type": "connection", "state": s.String(), "who": who, "session": e.Session})
	})
	r.peers[who] = p
	emit(packet{"type": "peer", "who": who, "session": e.Session, "name": e.Name})
	return p, nil
}
func (p *peer) describe(who string, offer, restart bool) error {
	var d webrtc.SessionDescription
	var err error
	if offer {
		d, err = p.pc.CreateOffer(&webrtc.OfferOptions{ICERestart: restart})
	} else {
		d, err = p.pc.CreateAnswer(nil)
	}
	if err != nil {
		return err
	}
	if err = p.pc.SetLocalDescription(d); err != nil {
		return err
	}
	signal(who, "description", d)
	return nil
}
func (r *room) receive(e event) error {
	who := e.From
	if r.group && who == "creator" && e.Kind == "removed" {
		r.remove(e.Person)
		return nil
	}
	if !valid(who, r.group) || who == r.me || uuid.Validate(e.Session) != nil {
		return nil
	}
	p := r.peers[who]
	if e.Kind == "leave" {
		if p != nil && p.session == e.Session {
			r.remove(who)
		}
		return nil
	}
	if e.Kind == "join" {
		signal(who, "here", nil)
	}
	sendFirst := offers(r.me, who, r.group)
	if p == nil || p.session != e.Session {
		if e.Kind != "join" && e.Kind != "here" && !(p == nil && e.Kind == "description" && !sendFirst) {
			return nil
		}
		r.remove(who)
		var err error
		if p, err = r.connect(e); err != nil {
			return err
		}
		if sendFirst {
			return p.describe(who, true, false)
		}
	}
	switch e.Kind {
	case "restart":
		if sendFirst {
			return p.describe(who, true, true)
		}
	case "description":
		var d webrtc.SessionDescription
		if err := json.Unmarshal(e.Data, &d); err != nil {
			return err
		}
		if sendFirst && d.Type != webrtc.SDPTypeAnswer || !sendFirst && d.Type != webrtc.SDPTypeOffer || len(d.SDP) > 60000 {
			return nil
		}
		if err := p.pc.SetRemoteDescription(d); err != nil {
			return err
		}
		if !sendFirst {
			if err := p.describe(who, false, false); err != nil {
				return err
			}
		}
		for _, c := range p.queued {
			_ = p.pc.AddICECandidate(c)
		}
		p.queued = nil
	case "candidate":
		var candidate webrtc.ICECandidateInit
		if err := json.Unmarshal(e.Data, &candidate); err != nil {
			return err
		}
		if p.pc.RemoteDescription() == nil {
			if len(p.queued) < 128 {
				p.queued = append(p.queued, candidate)
			}
		} else {
			_ = p.pc.AddICECandidate(candidate)
		}
	}
	return nil
}
func main() {
	if len(os.Args) != 2 || os.Args[1] != "--room" {
		return
	}
	input := bufio.NewScanner(os.Stdin)
	input.Buffer(make([]byte, 4096), 256*1024)
	var r *room
	for input.Scan() {
		var c command
		if json.Unmarshal(input.Bytes(), &c) != nil {
			return
		}
		if r == nil {
			if c.Op == "check" {
				emit(packet{"type": "check", "audio": checkAudio(), "video": checkVideo()})
				return
			}
			if c.Op != "start" {
				return
			}
			var err error
			r, err = newRoom(c)
			if err != nil {
				return
			}
			emit(packet{"type": "ready", "displays": displays()})
			continue
		}
		switch c.Op {
		case "quit":
			return
		case "event":
			if err := r.receive(c.Event); err != nil {
				fault("Die Verbindung zu einem Teilnehmer ist fehlgeschlagen.")
			}
		case "microphone":
			r.devices.microphone(c.Enabled, r.voice)
		case "camera", "screen", "off":
			r.devices.picture(c.Op, c.Display, r.video)
		case "restart":
			for id, p := range r.peers {
				if offers(r.me, id, r.group) {
					_ = p.describe(id, true, true)
				} else {
					signal(id, "restart", nil)
				}
			}
		}
	}
}
