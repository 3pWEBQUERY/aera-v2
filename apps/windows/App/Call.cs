using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    void Call(string path, bool group) => Go(group ? "Gruppengespräch" : "Gespräch", async p =>
    {
        var room = await Get(p, path + "/room");
        var box = Card(p);
        Header(box, group ? "Gruppengespräch" : "Dein Gespräch", "Kamera und Mikrofon sind beim Beitritt ausgeschaltet. Du kannst beides jederzeit einschalten.");
        if (!room.Rows("ice_servers").Any())
            LineOf(box, "Bei einer Direktverbindung können andere Teilnehmende deine IP-Adresse sehen.", 14, false, Muted);
        Put(box, Do("Jetzt beitreten", () => Join(p, path, group, room), true));
        Put(box, Btn("Zurück", Back));
    });

    sealed class VideoTile
    {
        public readonly Border View;
        public readonly Image Picture;
        public readonly TextBlock State;
        public readonly StackPanel Details;
        public readonly string Session;
        public DateTime LastFrame;
        public VideoTile(WrapPanel tiles, string session, string name, bool large)
        {
            Session = session;
            Details = Card(tiles, large ? 485 : 324);
            View = (Border)Details.Parent;
            Picture = Put(Details, new Image { Height = large ? 252 : 162, Stretch = Stretch.Uniform });
            LineOf(Details, name, 17, true);
            State = LineOf(Details, "Verbindung wird aufgebaut …", 13, false, Muted);
        }
    }

    async Task Join(Page p, string path, bool group, JObject room)
    {
        using var lifetime = CancellationTokenSource.CreateLinkedTokenSource(p.Token);
        var ct = lifetime.Token;
        var me = room.FirstText("me", "side");
        var session = Guid.NewGuid().ToString();
        using var engine = new CallEngine();
        Task Command(object value) => engine.Send(value, ct);
        var ready = await engine.Start(new { op = "start", me, group, servers = room.Rows("ice_servers") }, ct);
        if (ready.S("type") != "ready") throw new InvalidDataException("Der Raum konnte nicht geöffnet werden.");
        using var socket = await api.Connect(path + "/live?session=" + session, ct);
        ct.ThrowIfCancellationRequested();
        p.Children.Clear();
        var top = Card(p);
        var note = LineOf(top, "Du bist im Raum. Warte auf weitere Teilnehmende …", 15, true);
        var controls = Put(top, Row());
        var tiles = Put(p, Row());
        var local = new VideoTile(tiles, "", "Du", false);
        var guests = new Dictionary<string, VideoTile>();
        var microphone = false;
        var video = "off";
        var displays = ready.Rows("displays").Select(x => x.S()).ToArray();
        Button mic = null!, camera = null!, share = null!; ComboBox monitor = null!;
        mic = Put(controls, Do("Mikrofon ein", () => Sound(!microphone)));
        camera = Put(controls, Do("Kamera ein", () => Source(video == "camera" ? "off" : "camera")));
        monitor = Pick(controls, "Bildschirm auswählen", displays);
        share = Put(controls, Do("Bildschirm teilen", async () =>
        {
            if (video == "screen") await Source("off");
            else if (monitor.SelectedIndex >= 0 && Confirm("Den gesamten " + monitor.SelectedItem + " inklusive privater Benachrichtigungen für alle im Raum freigeben?"))
                await Source("screen");
        }));
        if (displays.Length == 0) monitor.Visibility = share.Visibility = Visibility.Collapsed;
        Put(controls, Do("Neu verbinden", () => Command(new { op = "restart" })));
        Put(controls, Btn("Verlassen", Back, true));
        void Refresh()
        {
            mic.Content = microphone ? "Stummschalten" : "Mikrofon ein";
            camera.Content = video == "camera" ? "Kamera aus" : "Kamera ein";
            share.Content = video == "screen" ? "Freigabe beenden" : "Bildschirm teilen";
            monitor.IsEnabled = video != "screen";
            local.State.Text = (microphone ? "Mikrofon an" : "Stumm") + "  ·  " +
                (video == "screen" ? "Bildschirm wird geteilt" : video == "camera" ? "Kamera an" : "Kamera aus");
            if (video == "off") local.Picture.Source = null;
        }
        async Task Sound(bool on)
        {
            await Command(new { op = "microphone", enabled = on });
            microphone = on;
            Refresh();
        }
        async Task Source(string source)
        {
            await Command(new { op = source, display = monitor.SelectedIndex });
            video = source;
            Refresh();
        }
        Refresh();
        void Remove(string who)
        {
            if (guests.TryGetValue(who, out var tile)) { tiles.Children.Remove(tile.View); guests.Remove(who); }
            if (guests.Count == 0) note.Text = "Du bist allein im Raum.";
        }
        void AddPeer(JObject message)
        {
            string who = message.S("who");
            Remove(who);
            var name = message.S("name");
            if (name == "") name = who == "creator" ? "Creator" : "Gast";
            var tile = guests[who] = new VideoTile(tiles, message.S("session"), name, !group);
            note.Text = (guests.Count + 1) + " Personen im Gespräch";
            if (!group || me != "creator" || !Guid.TryParse(who, out _)) return;
            var actions = Put(tile.Details, Row());
            Put(actions, Do("Stummschalten", async () =>
                await api.Send(path + "/room/mute", "POST", new { seat_id = who }, ct)));
            Put(actions, Do("Entfernen", async () =>
            {
                if (Confirm(name + " dauerhaft aus diesem Gespräch entfernen?"))
                    await api.Send(path + "/room/remove", "POST", new { seat_id = who }, ct);
            }));
        }
        async Task Listen()
        {
            while (!ct.IsCancellationRequested)
            {
                var evt = await Api.Receive(socket, ct);
                if (evt.S("kind") == "join" && evt.S("from") == me && evt.S("session") != session)
                    throw new InvalidDataException("Du bist auf einem anderen Gerät beigetreten.");
                if (evt.S("from") == "creator" && group)
                {
                    if (evt.S("kind") == "removed" && evt.S("person") == me) throw new Problem("room_removed", 403);
                    if (evt.S("kind") == "mute") { await Sound(false); note.Text = "Du wurdest stummgeschaltet."; }
                }
                await Command(new { op = "event", @event = evt });
            }
        }
        async Task MediaEvents()
        {
            while (!ct.IsCancellationRequested)
            {
                var message = await engine.Next();
                ct.ThrowIfCancellationRequested();
                var who = message.S("who");
                var tile = who == "self" ? local : guests.TryGetValue(who, out var guest) && guest.Session == message.S("session") ? guest : null;
                switch (message.S("type"))
                {
                    case "signal":
                        var signal = new JObject { ["session"] = session, ["kind"] = message.S("kind") };
                        if (message["data"] != null) signal["data"] = message["data"];
                        var body = group ? new JObject { ["to"] = message.S("to"), ["signal"] = signal } : signal;
                        await api.Send(path + "/signals", "POST", body, ct);
                        break;
                    case "peer": AddPeer(message); break;
                    case "leave": Remove(who); break;
                    case "mic": microphone = false; Refresh(); break;
                    case "video": video = "off"; Refresh(); break;
                    case "error": note.Text = message.S("text"); break;
                    case "connection" when tile != null:
                        tile.State.Text = message.S("state") switch
                        {
                            "connected" => "Verbunden",
                            "failed" => "Verbindung fehlgeschlagen",
                            "disconnected" => "Verbindung unterbrochen",
                            "closed" => "Getrennt",
                            _ => "Verbindung wird aufgebaut …"
                        };
                        break;
                    case "frame" when tile != null && (tile != local || video != "off"):
                        tile.Picture.Source = await Task.Run(() => Decode(Convert.FromBase64String(message.S("jpeg")), 270), ct);
                        tile.LastFrame = DateTime.UtcNow;
                        break;
                }
            }
        }
        var timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        timer.Tick += (_, _) =>
        {
            foreach (var tile in guests.Values)
                if (DateTime.UtcNow - tile.LastFrame > TimeSpan.FromSeconds(3)) tile.Picture.Source = null;
        };
        timer.Start();
        var live = Listen();
        var media = MediaEvents();
        try { await await Task.WhenAny(live, media); }
        catch (Exception e) when (!p.Token.IsCancellationRequested)
        {
            p.Children.Clear();
            var closed = Card(p);
            Header(closed, "Gespräch beendet", e is Problem or InvalidDataException ? e.Message : "Die Verbindung wurde getrennt.");
            var links = Put(closed, Row());
            Put(links, Btn("Erneut versuchen", Reload, true));
            Put(links, Btn("Zurück", Back));
        }
        finally
        {
            timer.Stop();
            lifetime.Cancel();
            socket.Abort();
            engine.Dispose();
            try { await Task.WhenAll(live, media); } catch { /* The other pipe closed with the room. */ }
        }
    }
}
