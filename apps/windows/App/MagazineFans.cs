using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    void MagazineLibrary(Page p, JObject data)
    {
        if (data.Rows("notices").Any())
        {
            var box = Card(p);
            Header(box, "Neu in deinen Heften");
            foreach (var notice in data.Rows("notices"))
            {
                var book = data.Rows("books").FirstOrDefault(x => x.S("id") == notice.S("book_id"));
                var kind = notice.S("kind") switch { "edition" => "Neue Ausgabe", "result" => "Ergebnis", "sponsor" => "Patenschaft", "refund" => "Erstattung", _ => "Wochenüberblick" };
                LineOf(box, kind + "   ·   " + book.S("title") + "   ·   " + DateText(notice.S("created_at")), 14, true);
                if (book == null) continue;
                foreach (var item in notice.Rows("issues"))
                    Put(box, Btn("Ausgabe " + item.S("episode") + "  " + item.S("headline"),
                        () => Magazine(book.S("handle"), book.S("slug"), item.S("stand"))));
            }
            Put(box, Do("Alle als gelesen markieren", async () =>
            {
                await api.Send("/fm/fan", "POST", new { op = "seen" }, p.Token);
                Reload();
            }));
        }
        if (data.Rows("albums").Any())
        {
            Section(p, "Meine Sammelalben");
            var list = Put(p, Row());
            foreach (var item in data.Rows("albums"))
                Put(list, Do(item.Title() + "  ·  " + item.S("season") + "  ·  " + item.S("day"), async () =>
                {
                    var read = await Get(p, "/fm/read?handle=" + Id(item.S("handle")) + "&slug=" + Id(item.S("slug")) + "&stand=" + Id(item.S("stand")));
                    Album(new Issue(read, item.S("stand")));
                }));
            Section(p, "Meine Hefte");
        }
        var cards = data.Rows("entries").Where(x => x["card"] is JObject).ToArray();
        if (cards.Length > 0)
        {
            var results = Card(p);
            Section(results, "Meine Ergebnisse");
            foreach (var entry in cards)
            {
                var score = entry.Obj("card");
                LineOf(results, score.Title() + "   ·   " + (score.S("points") == "" ? score.S("outcome") : score.S("points") + " Punkte"));
            }
        }
    }

    void Album(Issue issue) => Go("Sammelalbum", async p =>
    {
        var book = issue.Book.S("id");
        var stand = issue.Frame.S("id");
        var data = await Get(p, "/fm/album?book=" + Id(book) + "&stand=" + Id(stand));
        if (data.S("owner") != user.S("id")) throw new InvalidDataException("Das Album gehört zu einem anderen Konto.");
        Header(p, issue.Book.Title(), "Sammelalbum  ·  Ausgabe " + issue.Frame.S("episode"));
        var counter = LineOf(p, "", 18, true, Blue);
        var bar = Put(p, Row());
        var mode = Pick(bar, "Karten anzeigen", new[] { "Alle Spieler", "Gesammelt", "Noch offen" });
        var search = Input(p, "Name oder Position", limit: 80);
        var grid = Put(p, Row());
        var cards = new Dictionary<string, (Border view, string label, Button toggle, TextBlock state)>();
        bool busy = false;
        void Draw()
        {
            var selected = new HashSet<string>(data.Rows("players").Select(x => x.S()));
            counter.Text = selected.Count + " von " + issue.Players.Length + " Karten";
            foreach (var pair in cards)
            {
                var card = pair.Value;
                var got = selected.Contains(pair.Key);
                card.view.Visibility = Matches(card.label, search.Text) && (mode.SelectedIndex == 0 || got == (mode.SelectedIndex == 1)) ? Visibility.Visible : Visibility.Collapsed;
                card.state.Text = got ? "✓  Gesammelt" : "Noch offen";
                card.view.BorderBrush = Brush(got ? Blue : Line);
                card.toggle.Content = got ? "Entfernen" : "Sammeln";
                card.toggle.Visibility = data.Flag("editable") && !issue.Retained ? Visibility.Visible : Visibility.Collapsed;
            }
        }
        async Task Modify(bool add, string[] ids)
        {
            if (busy || ids.Length == 0) return;
            var update = issue.Collect(data, user.S("id"), add, ids);
            busy = true; grid.IsEnabled = bar.IsEnabled = false;
            try { data = await api.Send("/fm/album", "POST", update, p.Token); Draw(); }
            finally { grid.IsEnabled = bar.IsEnabled = true; busy = false; }
        }
        if (data.Flag("editable") && !issue.Retained)
            Put(bar, Do("Sichtbare sammeln", async () =>
            {
                var ids = cards.Where(x => x.Value.view.IsVisible && !data.Rows("players").Any(v => v.S() == x.Key)).Select(x => x.Key).ToArray();
                if (ids.Length > 0 && Confirm(ids.Length + " neue Karten ins Album aufnehmen?")) await Modify(true, ids);
            }));
        foreach (var player in issue.Players)
        {
            var id = player.S("id");
            var card = Card(grid, 235);
            var name = player.Title();
            var role = player.S("position") + "   ·   " + player.S("nation");
            var state = LineOf(card, "", 13, true, Blue);
            LineOf(card, name, 18, true);
            LineOf(card, role, 14, false, Muted);
            var button = Put(card, Do("Sammeln", () => Modify(!data.Rows("players").Any(v => v.S() == id), new[] { id })));
            cards[id] = ((Border)card.Parent, name + " " + role, button, state);
        }
        mode.SelectionChanged += (_, _) => Draw(); search.TextChanged += (_, _) => Draw(); Draw();
    });

    void MagazineTopics(Page p, Panel host, Issue issue, JObject data)
    {
        var card = Card(host);
        Header(card, "Mitteilungen zum Heft", "Beim Speichern wird diese Ausgabe zum aktuellen Lesestand.");
        var topics = data.Obj("reader").Rows("topics").Select(x => x.S()).ToArray();
        var controls = new[] { ("edition", "Neue Ausgaben"), ("result", "Spielergebnisse"), ("sponsor", "Patenschaften"), ("digest", "Wochenrückblick"), ("push", "Push auf registrierten Geräten") }
            .Select(pair => (pair.Item1, box: Check(card, pair.Item2, topics.Contains(pair.Item1)))).ToArray();
        Put(card, Do("Speichern", async () =>
        {
            var selected = controls.Where(x => x.box.IsChecked == true).Select(x => x.Item1).ToArray();
            await api.Send("/fm/fan", "POST", new { op = "progress", book = issue.Book.S("id"), episode = issue.Frame.N("episode"), topics = selected }, p.Token);
            data.Obj("reader")["topics"] = new JArray(selected);
            status.Text = "Benachrichtigungen gespeichert";
        }, true));
    }

    void Rounds(Page p, Panel host, Issue issue, JObject data)
    {
        foreach (var round in data.Rows("rounds").Where(x => x.S("snapshot_id") == issue.Frame.S("id")))
        {
            var rules = round.Obj("rules");
            var kind = rules.S("kind");
            var card = Card(host);
            Header(card, rules.Title(), "Bis " + DateText(rules.S("deadline")));
            if (rules.S("terms") != "") LineOf(card, rules.S("terms"));
            var choices = rules.Rows("choices").Select(x => x.S()).ToArray();
            var live = round.Rows("live");
            for (int i = 0; i < choices.Length && i < live.Count; i++) LineOf(card, choices[i] + "  ·  " + live[i].S() + " Stimmen");
            if (round["result"] is JObject result)
            {
                if (result.S("choice") != "" && result.N("choice") >= 0 && result.N("choice") < choices.Length)
                    LineOf(card, "Ergebnis   " + choices[result.N("choice")], 16, true);
                if (result.S("outcome") != "") LineOf(card, result.S("outcome"), 16, true);
                foreach (var row in round.Rows("ranking"))
                    LineOf(card, row.S("rank") + ".   " + (row.Flag("mine") ? "Du" : row.S("name")) + "   ·   " + row.S("points") + " Punkte", 14, row.Flag("mine"));
            }
            if (kind == "sponsor")
                foreach (var seat in data.Rows("seats").Where(x => x.S("round_id") == round.S("id")))
                {
                    var player = issue.Players.FirstOrDefault(x => x.S("id") == seat.S("player"));
                    LineOf(card, (player?.Title() ?? "Patenschaft") + "  ·  " + Label(seat.S("status")) + "  ·  " + DateText(seat.S("until_at")));
                    if (seat.S("status") is "wait" or "reserved" or "application" or "active")
                        Put(card, Do("Platz zurückgeben", async () =>
                        {
                            if (!Confirm("Diesen Platz zurückgeben?")) return;
                            await api.Send("/fm/fan", "POST", new { op = "cancel", book = issue.Book.S("id"), seat = seat.S("id") }, p.Token);
                            Reload();
                        }));
                }
            if (issue.Retained || issue.Book.Flag("archived") || round.S("published_at") != "" ||
                !DateTimeOffset.TryParse(rules.S("deadline"), out var due) || due <= DateTimeOffset.UtcNow) continue;
            if (user == null) { Put(card, Btn("Zum Mitmachen anmelden", () => SignIn())); continue; }
            if (!round.Flag("eligible")) { LineOf(card, "Du bist für diese Runde nicht stimmberechtigt."); continue; }
            var mine = round.Obj("mine").Obj("body");
            if (round["mine"] is JObject)
            {
                LineOf(card, "Deine Antwort ist eingegangen.", 14, true, Blue);
                if (kind != "manager" || rules.N("changes") <= mine.N("used")) continue;
                LineOf(card, "Verbleibende Wechsel   " + (rules.N("changes") - mine.N("used")));
            }
            var pool = rules.Rows("players").Select(x => x.S()).ToArray();
            var names = pool.Select(id => issue.Players.FirstOrDefault(x => x.S("id") == id)?.Title() ?? id).ToArray();
            Func<JObject> answer;
            if (kind is "quiz" or "board")
            {
                if (choices.Length == 0) continue;
                if (kind == "board") LineOf(card, rules.Flag("secret") ? "Geheime Abstimmung" : "Offene Abstimmung");
                var choice = Pick(card, "Antwort", choices, -1);
                answer = () => new JObject { ["choice"] = choice.SelectedIndex };
            }
            else if (kind == "manager" && pool.Length >= 5)
            {
                LineOf(card, "Wähle fünf verschiedene Spieler und einen Kapitän.");
                var saved = mine.Rows("players").Select(x => x.S()).ToArray();
                var team = Enumerable.Range(0, 5).Select(i => Pick(card, "Spieler " + (i + 1), names, saved.Length == 5 ? Array.IndexOf(pool, saved[i]) : i)).ToArray();
                var captain = Pick(card, "Kapitän", Array.Empty<string>());
                void Refresh() { var i = captain.SelectedIndex; captain.ItemsSource = team.Select(x => x.SelectedItem).ToArray(); captain.SelectedIndex = i < 0 ? Math.Max(0, Array.IndexOf(saved, mine.S("captain"))) : i; }
                Refresh(); foreach (var field in team) field.SelectionChanged += (_, _) => Refresh();
                answer = () =>
                {
                    if (team.Any(x => x.SelectedIndex < 0) || captain.SelectedIndex < 0) throw new InvalidDataException("Vervollständige dein Team.");
                    var picked = team.Select(x => pool[x.SelectedIndex]).ToArray();
                    return new JObject { ["players"] = new JArray(picked), ["captain"] = picked[captain.SelectedIndex] };
                };
            }
            else if (kind is "scouts" or "sponsor" && pool.Length > 0)
            {
                var player = Pick(card, "Spieler", names);
                if (kind == "sponsor")
                {
                    LineOf(card, rules.S("days") + " Tage  ·  " + rules.S("slots") + " Plätze pro Spieler");
                    Put(card, Do(rules.S("allocation") == "application" ? "Bewerben" : "Platz anfragen", async () =>
                    {
                        if (!Confirm("Für " + player.SelectedItem + " eine Patenschaft anfragen?")) return;
                        await api.Send("/fm/fan", "POST", new { op = "seat", book = issue.Book.S("id"), round = round.S("id"), player = pool[player.SelectedIndex] }, p.Token);
                        Reload();
                    })); continue;
                }
                var reason = Input(card, "Begründung (optional)", limit: 80);
                answer = () => new JObject { ["player"] = pool[player.SelectedIndex], ["text"] = reason.Text.Trim() };
            }
            else continue;
            Put(card, Do("Antwort abgeben", async () =>
            {
                var payload = issue.Answer(round, answer());
                if (!Confirm("Deine Antwort für „" + rules.Title() + "“ verbindlich einreichen?")) return;
                await api.Send("/fm/fan", "POST", payload, p.Token); Reload();
            }, true));
        }
    }

    void FanEntries(Page p, Panel host, Issue issue, JObject data, string handle, string slug)
    {
        var editable = user != null && !issue.Book.Flag("archived") && !issue.Retained;
        void Compose(Panel box, string kind, string title, string? parent = null)
        {
            var text = kind == "support" ? null : Input(box, title, lines: 3, limit: 1600);
            Put(box, Do(kind == "support" ? title : "Absenden", async () =>
            {
                var message = text?.Text.Trim() ?? "";
                if (text != null && message.Length == 0) throw new InvalidDataException("Schreib zuerst einen Text.");
                if (!Confirm("„" + title + "“ einreichen?")) return;
                var payload = new JObject { ["op"] = "entry", ["kind"] = kind, ["book"] = issue.Book.S("id"), ["stand"] = issue.Frame.S("id"), ["body"] = new JObject { ["text"] = message } };
                if (parent != null) payload["parent"] = parent;
                await api.Send("/fm/fan", "POST", payload, p.Token); Reload();
            }));
        }
        if (user == null) Put(host, Btn("Zum Mitmachen anmelden", () => SignIn()));
        else if (editable)
        {
            var bar = Put(host, Row());
            var editor = Put(host, new StackPanel());
            foreach (var (key, label) in new[] { ("proposal", "Vorschlag"), ("legend", "Legende"), ("transfer", "Transferidee") })
                if (issue.Has(key == "transfer" ? "market" : "board"))
                    Put(bar, Btn(label, () => { editor.Children.Clear(); Compose(Card(editor), key, label); }));
        }
        foreach (var entry in data.Rows("entries").Where(x => x.S("snapshot_id") == issue.Frame.S("id") && x.S("kind") is not ("support" or "answer")))
        {
            var box = Card(host); var body = entry.Obj("body");
            var title = entry.S("kind") switch { "proposal" => "Vorschlag", "legend" => "Legende", "transfer" => "Transferidee", "comment" => "Kommentar", "lineup" => "Meine Elf", "name" => "Namensvorschlag", _ => "Beitrag" };
            LineOf(box, title + "  ·  " + (entry.Flag("mine") ? "Du" : body.S("name") == "" ? "Fan" : body.S("name")), 16, true);
            if (body.S("text") != "") LineOf(box, body.S("text"));
            var bar = Put(box, Row());
            if (entry.Flag("mine"))
            {
                if (entry.S("kind") == "lineup") Put(bar, Do("Freigabelink kopieren", async () =>
                {
                    if (!Confirm("Einen neuen Link zu deiner Aufstellung erstellen? Ein vorheriger Link wird ungültig.")) return;
                    var result = await api.Send("/fm/fan", "POST", new { op = "share", entry = entry.S("id") }, p.Token);
                    Clipboard.SetText(Origin + "/c/" + Id(handle) + "/vereinsheft/" + Id(slug) + "?section=lineup&share=" + Id(result.S("token")));
                    status.Text = "Freigabelink kopiert";
                }));
                Put(bar, Do("Freigabe widerrufen", async () =>
                {
                    if (!Confirm("Die Freigabe widerrufen? Öffentlicher Text und Name werden entfernt. Ein Freigabelink wird ungültig.")) return;
                    await api.Send("/fm/fan", "POST", new { op = "revoke", entry = entry.S("id") }, p.Token); Reload();
                }));
            }
            if (!editable || entry.S("kind") is not ("proposal" or "transfer" or "legend" or "name" or "comment") ||
                entry.S("state") is not ("approved" or "watch" or "signed" or "implemented" or "declined" or "deferred")) continue;
            var editor = Put(box, new StackPanel());
            foreach (var (key, label) in new[] { ("comment", "Kommentieren"), ("support", "Unterstützen"), ("report", "Melden") })
                Put(bar, Btn(label, () => { editor.Children.Clear(); Compose(editor, key, label, entry.S("id")); }));
        }
        if (!host.Children.OfType<Border>().Any()) LineOf(host, "Zu dieser Ausgabe gibt es noch keine Beiträge.");
    }
}
