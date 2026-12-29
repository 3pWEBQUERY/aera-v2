using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using Microsoft.Win32;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    static string KeyFile(string owner, string kid) => "Key-" + Api.Fingerprint(owner + kid);
    async Task<Identity?> LocalKey(Page p)
    {
        var record = await Get(p, "/inbox/key"); var owner = record.S("owner");
        Identity.Require(owner != "" && user.S("id") == owner && record["key"] != null);
        var kid = record.Obj("key").S("kid");
        var stored = kid == "" ? null : Vault.Load(KeyFile(owner, kid));
        if (stored != null) return Identity.Load(stored, kid);
        var box = Card(p);
        if (record["key"]!.Type == JTokenType.Null)
        {
            Section(box, "Privates Postfach einrichten");
            LineOf(box, "Dein Schlüssel wird unter diesem Windows-Konto gespeichert. Sichere ihn anschliessend mit einem Passwort.");
            Put(box, Do("Schlüssel erstellen", async () =>
            {
                var fresh = new Identity();
                Vault.Save(KeyFile(owner, fresh.Kid), fresh.Serialize());
                await api.Send("/inbox/key", "PUT", fresh.Registration(owner), p.Token);
                Reload();
            }, true)); return null;
        }
        Identity.Require(kid.Length == 43);
        Section(box, "Dieses Gerät verbinden");
        LineOf(box, "Öffne dein Postfach auf einem verbundenen Gerät oder lade eine eigene Sicherung.");
        Put(box, Btn("Geräte verbinden", PairDevices, true));
        var password = Secret(box, "Passwort deiner Sicherung");
        Put(box, Do("Sicherung laden …", async () =>
        {
            var file = new OpenFileDialog { Filter = "Ovateo-Schlüssel|*.ovkey" };
            if (file.ShowDialog(this) != true) return;
            if (new FileInfo(file.FileName).Length > 32000) throw new InvalidDataException("Diese Datei ist zu gross.");
            var pass = password.Password; password.Clear();
            var restored = await Task.Run(() => Identity.Restore(File.ReadAllText(file.FileName), pass, kid), p.Token);
            p.Token.ThrowIfCancellationRequested();
            Vault.Save(KeyFile(owner, kid), restored.Serialize()); Reload();
        }));
        return null;
    }
    static PasswordBox Secret(Panel box, string label)
    {
        LineOf(box, label, 13, true);
        return Put(box, new PasswordBox { MaxLength = 512, Padding = new Thickness(9), Margin = new Thickness(0, 0, 0, 10) });
    }
    void BackupKey() => Go("Postfach sichern", async p =>
    {
        var identity = await LocalKey(p); if (identity == null) return;
        var panel = Center(p); Header(panel, "Schlüssel sichern", "Bewahre Datei und Passwort getrennt auf. Ohne das Passwort lässt sich die Sicherung nicht öffnen.");
        var password = Secret(panel, "Neues Passwort · mindestens 14 Zeichen"); var again = Secret(panel, "Passwort wiederholen");
        Put(panel, Do("Sicherung speichern …", async () =>
        {
            var pass = password.Password;
            if (pass.Length < 14 || pass != again.Password) throw new InvalidDataException("Prüfe Länge und Wiederholung des Passworts.");
            var file = new SaveFileDialog { Filter = "Ovateo-Schlüssel|*.ovkey", FileName = "Ovateo.ovkey", DefaultExt = ".ovkey" };
            if (file.ShowDialog(this) != true) return;
            var wire = await Task.Run(() => identity.Backup(pass), p.Token); p.Token.ThrowIfCancellationRequested();
            File.WriteAllText(file.FileName, wire); password.Clear(); again.Clear(); Back();
        }, true));
    });
    void PairDevices() => Go("Geräte verbinden", async p =>
    {
        var account = await Get(p, "/inbox/key"); var owner = account.S("owner"); var current = account.Obj("key"); var kid = current.S("kid");
        Identity.Require(owner == user.S("id") && owner != "" && kid.Length == 43);
        var stored = Vault.Load(KeyFile(owner, kid));
        var pending = (await Get(p, "/inbox/sync")).Obj("pending");
        var card = Center(p); Header(card, "Geräte verbinden");
        void Validate(JObject request) => Identity.Require(request.S("owner") == owner && request.S("kid") == kid && Guid.TryParse(request.S("id"), out _));
        if (pending.Count == 0 && stored == null)
        {
            var device = new Identity();
            var start = Do("Verbindung anfordern", async () =>
            {
                var created = (await api.Send("/inbox/sync", "POST", new { owner, kid, target = device.Public }, p.Token)).Obj("pending");
                Validate(created); var id = created.S("id");
                Identity.Require(created.Flag("mine") && created.Obj("target").S("kid") == device.Kid);
                card.Children.Clear(); LineOf(card, "Vergleiche diesen Code auf deinem bisherigen Gerät und bestätige ihn dort.");
                LineOf(card, Identity.PairCode(device.Public), 25, true, Blue);
                Put(card, Do("Bestätigung prüfen", async () =>
                {
                    var result = (await Get(p, "/inbox/sync")).Obj("pending"); Validate(result);
                    Identity.Require(result.Flag("mine") && result.S("id") == id && result.Obj("target").S("kid") == device.Kid);
                    if (result.S("transfer") == "") throw new InvalidDataException("Die Bestätigung steht noch aus.");
                    var restored = device.Receive(result.S("transfer"), owner, id, current);
                    var latest = await Get(p, "/inbox/key"); Identity.Require(latest.S("owner") == owner && latest.Obj("key").S("kid") == kid);
                    Vault.Save(KeyFile(owner, kid), restored.Serialize());
                    await api.Send("/inbox/sync/" + Id(id), "DELETE", ct: p.Token); Back();
                }, true));
                Put(card, Do("Abbrechen", () => Change("/inbox/sync/" + Id(id), "DELETE")));
            }, true); Put(card, start); return;
        }
        if (pending.Count == 0) { LineOf(card, "Starte die Verbindung auf dem neuen Gerät."); Put(card, Btn("Anfragen prüfen", Reload)); return; }
        Validate(pending); var path = "/inbox/sync/" + Id(pending.S("id"));
        if (!pending.Flag("mine") && stored != null)
        {
            var target = pending.Obj("target"); var code = Identity.PairCode(target);
            LineOf(card, "Bestätige nur, wenn auf deinem neuen Gerät derselbe Code angezeigt wird."); LineOf(card, code, 24, true);
            Put(card, Do("Gerät zulassen", async () =>
            {
                if (!Confirm("Stimmt der Code " + code + " auf beiden Geräten überein und möchtest du den Postfachschlüssel übertragen?")) return;
                var transfer = Identity.Load(stored, kid).Transfer(owner, pending.S("id"), target);
                await api.Send(path, "PUT", new { transfer }, p.Token); Back();
            }, true));
        }
        else LineOf(card, "Es gibt bereits eine offene Anfrage. Brich sie ab, um eine neue Verbindung zu starten.");
        Put(card, Do("Anfrage ablehnen", () => Change(path, "DELETE")));
    });
    void Inbox(bool creator = false, string filter = "all")
    {
        if (!Member()) return;
        Go("Postfach", async p =>
        {
            Header(p, creator ? "Creator-Postfach" : "Postfach");
            var bar = Put(p, Row());
            if (user.S("creator_id") != "") Put(bar, Btn(creator ? "Als Fan" : "Als Creator", () => Inbox(!creator)));
            Put(bar, Btn(filter == "all" ? "Ungelesen" : "Alle Nachrichten", () => Inbox(creator, filter == "all" ? "unread" : "all")));
            if (await LocalKey(p) != null) Add(bar, Btn("Geräte verbinden", PairDevices), Btn("Schlüssel sichern", BackupKey));
            if (creator) Put(bar, Btn("Neue Gruppe", () => GroupSettings(), true));
            var list = Put(p, new StackPanel());
            var path = "/conversations?as=" + (creator ? "creator" : "fan") + "&filter=" + filter + "&groups=1";
            async Task Load(string cursor)
            {
                var data = await Get(p, Param(path, "cursor", cursor));
                if (cursor == "") list.Children.Clear();
                void RowOf(JToken r, bool group)
                {
                    var card = Card(list); var title = group ? r.Title() : r.Obj(creator ? "fan" : "creator").Title();
                    if (title == "") title = r.FirstText("creator_name", "fan_name", "name", "title");
                    LineOf(card, (r.Flag("unread") ? "●  " : "") + (title == "" ? "Unterhaltung" : title), 17, true);
                    LineOf(card, (group ? "Gruppe   " : "") + DateText(group ? r.FirstText("last_message_at", "updated_at") : r.Obj("last_message").S("created_at")), 13, false, Muted);
                    Put(card, Btn(r.Flag("invited") ? "Einladung prüfen" : "Nachrichten", () => Conversation(Id(r.S("id")), group)));
                }
                if (cursor == "") foreach (var g in data.Rows("groups")) RowOf(g, true);
                foreach (var item in data.Rows()) RowOf(item, false);
                if (cursor == "" && data.Rows().Count == 0 && data.Rows("groups").Count == 0) LineOf(list, "Keine Nachrichten in dieser Ansicht.");
                var next = data.S("next_cursor"); if (next != "" && next != cursor)
                {
                    Button? more = null; more = Do("Weitere Unterhaltungen", async () => { await Load(next); list.Children.Remove(more); }); Put(list, more);
                }
            }
            await Load("");
            _ = Watch(p, "", x => x.S("type") is "message" or "seen", () => Load(""));
        }, true);
    }
    bool Trust(Page p, Identity key, JObject room, string? group)
    {
        var owner = room.S("owner"); var peers = room.Rows("peers");
        Identity.Require(owner != "" && owner == user.S("id"));
        if (room.N("waiting") > 0 || peers.Count == 0) { LineOf(p, "Der Schlüssel der Gegenseite ist noch nicht verfügbar."); return false; }
        Identity.Require(peers.Any(x => x.Flag("me") && x.S("kid") == key.Kid));
        var file = "Trust-" + Api.Fingerprint(owner + "." + (group ?? room.S("creator") + "." + room.S("fan")));
        var pins = string.Join("\n", peers.Select(x => (x.Flag("admin") ? "a." : "m.") + x.S("kid")).OrderBy(x => x, StringComparer.Ordinal));
        var previous = Vault.Load(file);
        if (previous == null) Vault.Save(file, pins);
        else if (previous != pins)
        {
            var box = Card(p); Section(box, "Schlüssel oder Teilnehmende haben sich geändert");
            LineOf(box, "Vergleiche die neuen Fingerabdrücke mit deinen Kontakten, bevor du fortfährst.");
            LineOf(box, pins); Put(box, Btn("Änderung bestätigen", () => { Vault.Save(file, pins); Reload(); })); return false;
        }
        Put(p, new Expander { Header = "Ende-zu-Ende verschlüsselt · Fingerabdrücke", Content = Txt(pins, 12), Margin = new Thickness(0, 0, 0, 14) });
        return true;
    }
    void PaidMessage(Panel panel, JObject contact, Identity key, JObject room)
    {
        if (!contact.Flag("paid_messages_enabled") || contact.Rows("prices").Count == 0) return;
        var box = new StackPanel();
        Put(panel, new Expander { Header = "Bezahlte Nachricht · Antwortfrist " + contact.S("reply_deadline_days") + " Tage", Content = box, IsExpanded = !contact.Flag("can_write_free") });
        var input = Input(box, "Bezahlte Nachricht", "", 4, 2000);
        LineOf(box, "Der Text wird verschlüsselt. Der Versand erfolgt nach der Zahlung.", 13, false, Muted);
        var buttons = Put(box, Row());
        foreach (var price in contact.Rows("prices"))
            Put(buttons, Do("Preis prüfen  ·  " + price.Money(), async () =>
            {
                if (string.IsNullOrWhiteSpace(input.Text)) throw new InvalidDataException("Schreibe zuerst eine Nachricht.");
                var item = new JObject { ["kind"] = "paid_message", ["seal"] = key.Paid(input.Text.Trim(), room) };
                await SingleOrder(page, room.S("creator"), item, price.S("currency"));
            }));
    }
    void Compose(JObject creator)
    {
        if (!Member()) return;
        Go("Neue Nachricht", async p =>
        {
            var contact = await Get(p, "/creators/" + Id(creator.S("handle")) + "/contact");
            if (contact.S("conversation_id") != "") { Conversation(Id(contact.S("conversation_id")), false, replace: true); return; }
            Header(p, "An " + creator.Title()); var key = await LocalKey(p); if (key == null) return;
            var id = Id(creator.S("id")); var room = await Get(p, "/inbox/directory?creator_id=" + id);
            if (!Trust(p, key, room, null)) return;
            PaidMessage(p, contact, key, room);
            if (!contact.Flag("can_write_free")) { if (!contact.Flag("paid_messages_enabled")) LineOf(p, "Zum Schreiben brauchst du eine Freischaltung."); return; }
            var text = Input(p, "Nachricht", "", 5, 2000);
            Put(p, Do("Verschlüsselt senden", async () =>
            {
                var seal = key.Seal(text.Text.Trim(), room, null);
                var created = await api.Send("/conversations", "POST", new { creator_id = id, seal }, p.Token);
                Conversation(Id(created.S("id")), false, replace: true);
            }, true));
        });
    }
    void Conversation(string id, bool group, string before = "", bool replace = false) => Go("Unterhaltung", async p =>
    {
        var path = (group ? "/inbox/groups/" : "/conversations/") + id;
        var info = await Get(p, group ? Param(path, "before", before) : path);
        Header(p, info.Title() == id ? "Unterhaltung" : info.Title());
        if (info.Flag("invited"))
        {
            Add(p, Do("Gruppe beitreten", () => Change(path, "PATCH", new { action = "accept" }), true), Do("Ablehnen", async () => { await api.Send(path, "PATCH", new { action = "leave" }, p.Token); Back(); })); return;
        }
        if (group) Put(p, Btn("Gruppe und Teilnehmende", () => GroupSettings(info)));
        var key = await LocalKey(p); if (key == null) return;
        var room = group ? info.Obj("security") : await Get(p, "/inbox/directory?conversation_id=" + id);
        var groupId = group ? id : null;
        if (!Trust(p, key, room, groupId)) return;
        var data = group ? info : await Get(p, Param(path + "/messages", "cursor", before));
        var rows = data.Rows(); var next = group ? (data.Flag("more") ? rows.LastOrDefault().S("seq") : "") : data.S("next_cursor");
        if (next != "") Put(p, Btn("Ältere Nachrichten", () => Conversation(id, group, next)));
        var scope = group ? id : "dm:" + id;
        var fan = !group && !room.Flag("admin");
        JObject? contact = null;
        if (fan && before == "" && !info.Flag("blocked") && info.Obj("creator").S("handle") != "")
            contact = await Get(p, "/creators/" + Id(info.Obj("creator").S("handle")) + "/contact");
        var canSend = before == "" && !info.Flag("blocked") && (contact == null || contact.Flag("can_write_free")) && (!group || info.Flag("enabled") && (!info.Flag("only_admins") || info.Flag("admin")));
        var composer = new StackPanel();
        var replyInfo = LineOf(composer, "", 13, true, Blue);
        var text = Input(composer, "Antwort", "", 3, 2000);
        var fileList = Put(composer, new StackPanel()); var files = new JArray();
        JToken? reply = null; JObject? payload = null; string nonce = "";
        void Changed() { payload = null; nonce = Guid.NewGuid().ToString(); }
        text.TextChanged += (_, _) => Changed(); Changed();
        var controls = Put(composer, Row());
        var cancel = Btn("Antwortbezug entfernen", () => { reply = null; replyInfo.Text = ""; Changed(); });
        cancel.Visibility = Visibility.Collapsed;
        var messages = Put(p, new StackPanel());
        var serial = 0;
        async Task Refresh()
        {
            var ticket = ++serial;
            var items = await Get(p, group ? path : path + "/messages");
            var directory = group ? items.Obj("security") : await Get(p, "/inbox/directory?conversation_id=" + id);
            if (ticket != serial) return;
            string Members(JObject value) => string.Join("|", value.Rows("peers").Select(x => x.S("kid") + ":" + x.S("start") + ":" + x.S("admin")).OrderBy(x => x, StringComparer.Ordinal));
            if (directory.S("owner") != room.S("owner") || directory.N("waiting") != 0 || Members(directory) != Members(room) ||
                group && (info.Flag("only_admins") != items.Flag("only_admins") || info.Flag("enabled") != items.Flag("enabled")))
            {
                composer.IsEnabled = false;
                throw new InvalidDataException("Die Gruppe oder die Schlüssel haben sich geändert. Sichere deinen Entwurf und lade die Unterhaltung neu.");
            }
            if (JToken.DeepEquals(rows, items.Rows())) return;
            bool atEnd = scroll.ScrollableHeight - scroll.VerticalOffset < 75;
            rows = items.Rows();
            RenderRows();
            if (IsActive && atEnd && rows.Count > 0)
            {
                scroll.ScrollToEnd();
                if (group) await api.Send(path, "PATCH", new { action = "read", seq = rows.First()!.N("seq") }, p.Token);
                else await api.Send(path + "/read", "POST", ct: p.Token);
            }
        }
        void RenderRows()
        {
            messages.Children.Clear();
            foreach (var r in rows.Reverse())
            {
                var mine = group ? r.Flag("mine") : r.Flag("from_creator") == room.Flag("admin");
                var box = Card(messages);
                var bubble = (Border)box.Parent;
                bubble.CornerRadius = new CornerRadius(18);
                bubble.Background = Brush(mine ? "#E7EEFF" : "#EEF1F6");
                bubble.BorderThickness = new Thickness(0);
                bubble.Margin = new Thickness(mine ? 44 : 0, 0, mine ? 0 : 44, 10);
                bubble.HorizontalAlignment = mine ? HorizontalAlignment.Right : HorizontalAlignment.Left;
                bubble.MaxWidth = Math.Max(235, Math.Min(720, ActualWidth - 140));
                var who = mine ? "Du" : r.S("author") != "" ? r.S("author") : r.Flag("from_creator") ? "Creator" : "Mitglied";
                var date = DateText(r.S("created_at")) + (r.Flag("edited") ? "  ·  Bearbeitet" : "");
                LineOf(box, who + "   ·   " + date, 12, true, Muted);
                if (r.Flag("deleted")) { LineOf(box, "Nachricht gelöscht", 13, false, Muted); continue; }
                var body = r.S("body"); var privateFiles = new JArray();
                if (r["seal"] != null && r["seal"]!.Type != JTokenType.Null)
                {
                    try
                    {
                        var message = key.OpenMessage(r, room, groupId);
                        body = message.S("body"); privateFiles = message.Rows("files");
                    }
                    catch { LineOf(box, "🔒 Nachricht auf diesem Gerät nicht lesbar.", 14, false, Muted); continue; }
                }
                if (r.S("reply_seq") != "" || r.S("reply_to_id") != "") LineOf(box, "↳ Antwort", 12, true, Blue);
                LineOf(box, body, 16);
                if (!group && r["paid"] is JObject paid)
                    LineOf(box, "Bezahlte Nachricht  ·  " + paid.Obj("amount").Money() + "  ·  " + Label(paid.S("status")) + "  ·  Antwort bis " + DateText(paid.S("reply_due_at")), 13, true, Blue);
                if (!group && r["unlock"] is JObject unlock)
                {
                    var price = unlock.Obj("price");
                    if (fan && !unlock.Flag("unlocked"))
                        Put(box, Btn("Anhang freischalten  ·  " + price.Money(), () => Purchase(Id(room.S("creator")), "message_unlock", new JObject { ["id"] = Id(unlock.S("id")), ["title"] = "Anhang freischalten" }, price)));
                    else LineOf(box, (unlock.Flag("unlocked") ? "Freigeschaltet" : "Dateiangebot") + "  ·  " + price.Money(), 13, true, Blue);
                }
                foreach (var f in privateFiles)
                    Put(box, Do("Anhang speichern  ·  " + Path.GetFileName(f.S("name")), () => DownloadPrivate(p, path, scope, f)));
                foreach (var f in r.Rows("attachments").Where(x => !x.Flag("locked"))) if (f["media"] is JObject media) Media(p, box, media);
                if (before == "") MessageOptions(p, box, r, key, room, path, groupId, canSend, info.Flag("admin"), privateFiles, body, Refresh);
                if (canSend && !r.Flag("deleted")) Put(box, Btn("Antworten", () =>
                {
                    reply = r[group ? "seq" : "id"];
                    replyInfo.Text = "Antwort an " + who + "   ·   " + date;
                    cancel.Visibility = Visibility.Visible; Changed(); text.Focus(); text.BringIntoView();
                }));
            }
        }
        RenderRows();
        if (before != "") { Put(p, Btn("Aktuelle Nachrichten", () => Conversation(id, group))); return; }
        if (contact != null) PaidMessage(p, contact, key, room);
        if (canSend)
        {
            TextBox? cost = null; ComboBox? currency = null;
            if (!group && room.Flag("admin"))
            {
                var sale = new StackPanel();
                Put(composer, new Expander { Header = "Anhänge gegen Bezahlung anbieten", Content = sale });
                cost = Input(sale, "Preis von 1 bis 1000 (leer für kostenlose Anhänge)", limit: 7);
                currency = Pick(sale, "Währung", new[] { "CHF", "EUR", "USD" });
                cost.TextChanged += (_, _) => Changed();
                currency.SelectionChanged += (_, _) => Changed();
            }
            Put(p, composer);
            var send = Do("Verschlüsselt senden", async () =>
            {
                if (string.IsNullOrWhiteSpace(text.Text) && files.Count == 0) throw new InvalidDataException("Schreibe eine Nachricht oder füge eine Datei hinzu.");
                if (payload == null)
                {
                    if (cost != null && cost.Text.Trim() != "")
                    {
                        var value = Minor(cost.Text);
                        if (files.Count == 0 || value < 100 || value > 100000) throw new InvalidDataException("Wähle einen Anhang und einen gültigen Preis.");
                        var price = new JObject { ["currency"] = (string)currency!.SelectedItem, ["amount_minor"] = value };
                        if (!Confirm("Diese Anhänge für " + price.Money() + " anbieten? Der Nachrichtentext bleibt ohne Bezahlung lesbar.")) return;
                        payload = key.Offer(text.Text.Trim(), room, files, reply, price);
                    }
                    else payload = new JObject { ["seal"] = key.Seal(text.Text.Trim(), room, groupId, files, reply) };
                    if (!group && reply != null) payload["reply_to_id"] = reply;
                }
                composer.IsEnabled = false;
                try { await api.Send(path + "/messages", "POST", payload, p.Token, nonce); Reload(); }
                finally { composer.IsEnabled = true; }
            }, true);
            var attach = Do("Datei anhängen …", async () =>
            {
                if (files.Count >= 10) throw new InvalidDataException("Maximal zehn Anhänge.");
                send.IsEnabled = false;
                try
                {
                    var file = await UploadPrivate(p, path, scope); if (file == null) return;
                    files.Add(file); Changed();
                    Button? remove = null;
                    remove = Btn("Entfernen  ·  " + file.S("name"), () => { file.Remove(); fileList.Children.Remove(remove); Changed(); });
                    Put(fileList, remove);
                }
                finally { send.IsEnabled = true; }
            });
            if (contact != null && !contact.Flag("can_attach")) attach.Visibility = Visibility.Collapsed;
            Add(controls, send, attach, cancel);
        }
        else if (contact != null && !contact.Flag("paid_messages_enabled")) LineOf(p, "Zum Schreiben brauchst du eine Freischaltung.");
        if (rows.Count > 0)
        {
            try
            {
                if (group) await api.Send(path, "PATCH", new { action = "read", seq = rows.First()!.N("seq") }, p.Token);
                else if (info.Flag("unread")) await api.Send(path + "/read", "POST", ct: p.Token);
            }
            catch (Problem) {/* Beim erneuten Öffnen nochmals versuchen. */}
        }
        if (!p.Token.IsCancellationRequested) scroll.ScrollToEnd();
        _ = Watch(p, "", x => x.S("type") == "message" && x.S("conversation_id") == id, Refresh);
    }, replace: replace);
}
