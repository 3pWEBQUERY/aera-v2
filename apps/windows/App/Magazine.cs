using System;
using System.IO;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    void Magazines(bool library = false, string before = "")
    {
        if (library && !Member()) return;
        var title = library ? "Meine Vereinshefte" : "Vereinshefte";
        Go(title, async p =>
        {
            Header(p, title);
            Put(p, Btn(library ? "Vereinshefte entdecken" : "Meine Vereinshefte", () => Magazines(!library)));
            var data = await Get(p, library ? Param("/fm/library", "before", before) : "/fm/index");
            if (library) MagazineLibrary(p, data);
            var books = data.Rows(library ? "books" : "items");
            if (books.Count == 0) { LineOf(p, "Keine Hefte verfügbar."); return; }
            var filter = Input(p, "Heft oder Creator suchen", limit: 100);
            var list = Put(p, new StackPanel());
            foreach (var book in books.OrderByDescending(b => b.Flag("favorite")))
            {
                var card = Card(list);
                var label = (book.Flag("favorite") ? "★  " : "") + book.Title() + "   ·   @" + book.S("handle");
                LineOf(card, label, 18, true);
                if (book.S("description") != "") LineOf(card, book.S("description"));
                Put(card, Btn("Heft lesen", () => Magazine(book.S("handle"), book.S("slug")), true));
                filter.TextChanged += (_, _) => ((Border)card.Parent).Visibility = Matches(label, filter.Text) ? Visibility.Visible : Visibility.Collapsed;
            }
            if (library && data.S("before") != "") Put(p, Btn("Weitere Hefte", () => Magazines(true, data.S("before"))));
        });
    }
    void Magazine(string handle, string slug, string stand = "") => Go("Vereinsheft", async p =>
    {
        var query = "?handle=" + Id(handle) + "&slug=" + Id(slug);
        var data = await Get(p, Param("/fm/read" + query, "stand", stand));
        if (data.Rows("locked").Count > 0)
        {
            var locked = Card(p); LineOf(locked, "Geschützte Ausgaben", 16, true);
            foreach (var teaser in data.Rows("locked").Select(x => x.S("teaser")).Where(t => t != "").Distinct()) LineOf(locked, teaser);
            Put(locked, Btn("Zugänge ansehen", () => Creator(handle, "Angebote")));
        }
        if (data.Rows("frames").Count == 0) { if (data.Rows("locked").Count == 0) LineOf(p, "Keine Ausgabe verfügbar."); return; }
        var issue = new Issue(data, stand); var frame = issue.Frame; var editor = issue.Story; var snapshot = issue.Snapshot;
        var cover = Card(p);
        LineOf(cover, issue.Book.Title() + "   /   Ausgabe " + frame.S("episode") + "   /   " + frame.S("day"), 13, true, Blue);
        Header(cover, issue.Has("cover") && editor.S("headline") != "" ? editor.S("headline") : issue.Book.Title());
        var archive = data.Rows("archive");
        var index = data.Rows("index").Count > 0 ? data.Rows("index") : archive;
        var top = Put(cover, Row());
        if (index.Count > 0)
        {
            var choices = Pick(top, "Ausgabe", index.Select(x => "Ausgabe " + x.S("episode") + "   ·   " + x.S("day")), index.ToList().FindIndex(x => x.S("id") == frame.S("id")));
            choices.SelectionChanged += (_, _) => { if (choices.SelectedIndex >= 0) Magazine(handle, slug, index[choices.SelectedIndex].FirstText("lineage", "id")); };
        }
        if (stand != "") Put(top, Btn("Aktuelle Ausgabe", () => Magazine(handle, slug)));
        if (data.S("nextLineage") != "") Put(top, Btn("Nächste Ausgabe", () => Magazine(handle, slug, data.S("nextLineage"))));
        Put(top, Btn("Link kopieren", () => Clipboard.SetText(Origin + "/c/" + handle + "/vereinsheft/" + slug + "?stand=" + Id(frame.FirstText("lineage", "id")))));
        if (issue.Has("pdf") && issue.Has("paper") && editor.S("paper") != "")
            Put(top, Do("PDF speichern", () => Document(p, "/fm/pdf" + query + "&stand=" + Id(frame.S("id")), "Vereinsheft-" + frame.N("episode") + ".pdf")));
        if (user != null)
        {
            var options = Put(cover, Row());
            var favorite = issue.Retained ? null : Check(options, "Favorit", data.Obj("reader").Flag("favorite"));
            Put(options, Do("Lesestand speichern", async () =>
            {
                var update = new JObject { ["op"] = "progress", ["book"] = issue.Book.S("id"), ["episode"] = frame.N("episode") };
                if (favorite != null) update["favorite"] = favorite.IsChecked == true;
                await api.Send("/fm/fan", "POST", update, p.Token); status.Text = "Lesestand gespeichert";
            }));
        }
        if (issue.Has("squad") && issue.Players.Length > 0 && !issue.Retained)
            Put(top, Btn("Sammelalbum", () => { if (Member()) Album(issue); }));
        var navigation = Put(p, Row()); var content = Put(p, new StackPanel());
        void Tab(string title, Action render)
        {
            Button? button = null;
            void Show()
            {
                content.Children.Clear();
                foreach (Button b in navigation.Children) { b.Background = Brush(b == button ? Ink : "#EEF1F6"); b.Foreground = Brush(b == button ? White : Ink); }
                render();
            }
            button = Put(navigation, Btn(title, Show));
            if (navigation.Children.Count == 1) Show();
        }
        Tab("Magazin", () =>
        {
            var article = Card(content);
            if (editor.S("correction") != "") LineOf(article, editor.S("correction"), 14, true, Muted);
            if (editor.S("teaser") != "") LineOf(article, editor.S("teaser"), 19, true);
            foreach (var field in new[] { "story", "paper" })
            {
                if (!issue.Has(field == "story" ? "cover" : "paper") || editor.S(field) == "") continue;
                var copy = LineOf(article, editor.S(field), 18); copy.FontFamily = new FontFamily("Georgia"); copy.LineHeight = 29;
            }
            if (article.Children.Count == 0) LineOf(article, issue.Book.S("description"));
        });
        if (issue.Has("matches")) Tab("Spiele", () =>
        {
            foreach (var game in snapshot.Rows("matches").OrderByDescending(x => x.S("day")))
            {
                var card = Card(content);
                LineOf(card, game.S("day") + "  ·  " + game.S("competition") + "   " + game.S("stage"), 13, true, Muted);
                var score = game.S("homeGoals") == "" || game.S("awayGoals") == "" ? "–" : game.S("homeGoals") + " : " + game.S("awayGoals");
                LineOf(card, game.S("home") + "    " + score + "    " + game.S("away"), 18, true);
                if (game.S("report") != "") LineOf(card, game.S("report"));
                foreach (var (field, title) in new[] { ("shots", "Schüsse"), ("possession", "Ballbesitz"), ("corners", "Eckbälle"), ("xg", "Erwartete Tore") })
                    if (game.Rows(field).Count == 2) LineOf(card, title + "    " + string.Join("  /  ", game.Rows(field).Select(x => x.S())), 13, false, Muted);
            }
        });
        if (issue.Has("season")) Tab("Tabelle", () =>
        {
            foreach (var league in snapshot.Rows("tables").GroupBy(x => x.S("competition")))
            {
                var table = Card(content); Section(table, league.Key);
                void Rank(string rank, string name, string played, string goals, string points, bool own)
                {
                    var row = Put(table, new DockPanel());
                    void Cell(string text, double width, Dock dock) { var value = Txt(text, 14, own, own ? Blue : Ink); value.Width = width; value.Margin = new Thickness(3, 5, 3, 5); DockIt(row, value, dock); }
                    Cell(rank, 40, Dock.Left); Cell(points, 55, Dock.Right); Cell(goals, 75, Dock.Right); Cell(played, 60, Dock.Right); Cell(name, double.NaN, Dock.Left);
                }
                Rank("Platz", "Team", "Spiele", "Tore", "Punkte", true);
                foreach (var team in league.OrderBy(t => t.N("position"))) Rank(team.S("position"), team.Title(), team.S("played"), team.S("for") + " : " + team.S("against"), team.S("points"), team.S("team") == snapshot.S("team"));
            }
        });
        if (issue.Players.Length > 0) Tab("Kader", () =>
        {
            var grid = Put(content, Row());
            foreach (var player in issue.Players)
            {
                var box = Card(grid, 245); LineOf(box, player.Title(), 16, true);
                LineOf(box, player.S("position") + "   ·   " + player.S("nation") + (player.Flag("captain") ? "   ·   Kapitän" : ""), 13, false, Muted);
                foreach (var k in new[] { "role", "born", "height" }) if (player.S(k) != "") LineOf(box, player.S(k));
            }
        });
        if (data.Rows("rounds").Any(x => x.S("snapshot_id") == frame.S("id")))
            Tab("Mitspielen", () => Rounds(p, content, issue, data));
        if (!issue.Retained && (issue.Has("market") || issue.Has("board") || issue.Has("sponsors") || data.Rows("entries").Any()))
            Tab("Fanbeiträge", () => FanEntries(p, content, issue, data, handle, slug));
        if (user != null && !issue.Retained) Tab("Benachrichtigungen", () => MagazineTopics(p, content, issue, data));
        if (issue.CanLineup) Tab("Meine Elf", () => Lineup(p, content, issue, data));
    });
    void Lineup(Page p, Panel host, Issue issue, JObject data)
    {
        if (user == null) { Put(host, Btn("Zum Aufstellen anmelden", () => SignIn())); return; }
        var saved = data.Rows("entries").FirstOrDefault(x => x.Flag("mine") && x.S("kind") == "lineup" && x.S("snapshot_id") == issue.Frame.S("id")).Obj("body");
        var form = Card(host);
        Section(form, "Meine Elf");
        var shape = Pick(form, "Formation", Issue.Formations, Math.Max(0, Array.IndexOf(Issue.Formations, saved.S("formation"))));
        var keepers = issue.Players.Where(x => x.S("position") is "GK" or "TW").ToList();
        var players = keepers.Take(1).Concat(issue.Players.Where(x => x.S("position") is not ("GK" or "TW"))).Concat(keepers.Skip(1)).ToList();
        var ids = saved.Rows("players");
        var rows = Enumerable.Range(0, 11).Select(i =>
        {
            var index = ids.Count == 11 ? players.FindIndex(x => x.S("id") == ids[i].S()) : -1;
            var row = Put(form, Row()); var label = Txt((i + 1).ToString(), 14, true); label.Width = 42; Put(row, label);
            return Pick(row, "Platz " + (i + 1), players.Select(x => x.Title() + "  ·  " + x.S("position")), index < 0 ? i : index);
        }).ToArray();
        LineOf(form, "Kapitän", 14, true);
        var leader = Pick(form, "Kapitän", Array.Empty<string>());
        string[] Ids() => rows.Select(r => players[r.SelectedIndex].S("id")).ToArray();
        void Update()
        {
            var selected = leader.SelectedIndex; leader.ItemsSource = rows.Select(x => x.SelectedItem).ToArray();
            leader.SelectedIndex = selected < 0 ? Math.Max(0, Array.IndexOf(Ids(), saved.S("captain"))) : selected;
        }
        Update(); foreach (var r in rows) r.SelectionChanged += (_, _) => Update();
        Put(form, Do("Aufstellung einreichen", async () =>
        {
            var idsNow = Ids(); var payload = issue.Lineup(idsNow, idsNow[leader.SelectedIndex], (string)shape.SelectedItem);
            if (!Confirm("Diese Aufstellung für Ausgabe " + issue.Frame.S("episode") + " einreichen?")) return;
            await api.Send("/fm/fan", "POST", payload, p.Token); Reload();
        }, true));
    }
}
