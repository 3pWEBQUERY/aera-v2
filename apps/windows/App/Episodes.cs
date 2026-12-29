using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    void FanPass(Page p, JObject pass)
    {
        var saved = pass.Rows("saved").OrderBy(x => x.S("completed_at") != "")
            .ThenBy(x => x.S("planned_on") == "" ? "~" : x.S("planned_on")).ToArray();
        if (saved.Any())
        {
            var top = Put(p, Row());
            LineOf(top, "Mein Plan    ", 20, true);
            var recipes = saved.Where(x => !x.Flag("changed") && x.Rows("ingredients").Any()).ToArray();
            if (recipes.Length > 0) Put(top, Btn("Einkaufsliste", () => Shopping(recipes), true));
            var grid = Put(p, Row());
            foreach (var item in saved)
            {
                var box = Card(grid, 310);
                var date = item.S("planned_on");
                LineOf(box, item.S("creator") + (date == "" ? "" : "   ·   " + date), 13, true, Muted);
                LineOf(box, item.Title(), 18, true);
                if (item.S("sponsor") != "") LineOf(box, "Werbung  ·  " + item.S("sponsor"), 13, false, Muted);
                if (item.Flag("changed")) LineOf(box, "Inhalt wurde aktualisiert", 14, true, Blue);
                else if (item.N("steps") > 0) LineOf(box, item.Rows("done").Count + " von " + item.N("steps") + " erledigt");
                if (item.S("note") != "") LineOf(box, item.S("note"));
                var controls = Put(box, Row());
                Put(controls, Btn(item.Flag("live") ? "Jetzt live" : "Öffnen", () => Episode(item.S("handle"), Id(item.S("id"))), true));
                Put(controls, Do("Entfernen", async () =>
                {
                    if (!Confirm("„" + item.Title() + "“ mit Notizen und Fortschritt aus deinem Plan entfernen?")) return;
                    await api.Send("/episodes/forget", "POST", new { id = item.S("id"), revision = item.N("revision") }, p.Token); Reload();
                }));
            }
        }
        foreach (var (field, label) in new[] { ("memberships", "Mitgliedschaften"), ("tickets", "Termine und Tickets"), ("library", "Produkte und Kurse"), ("streaks", "Mitgliedsdauer"), ("rewards", "Treueprämien"), ("history", "Abstimmungen und Wartelisten") })
        {
            if (!pass.Rows(field).Any()) continue;
            Section(p, label);
            foreach (var item in pass.Rows(field))
            {
                var row = Card(p);
                if (field == "streaks")
                {
                    LineOf(row, item.S("creator") + "  ·  " + item.N("months") + " Monate" + (item.Flag("paused") ? "  ·  Pausiert" : ""), 16, true);
                    continue;
                }
                LineOf(row, item.Title(), 17, true);
                LineOf(row, item.S("creator") + "   ·   " + DateText(item.S("date")), 13, false, Muted);
                if (item.S("detail") != "") LineOf(row, item.S("detail"));
                if (item.S("url") != "") Put(row, Btn("Öffnen", () => Navigate(item.S("url"))));
            }
        }
        if (!saved.Any() && !pass.Properties().Any(x => x.Value is JArray a && a.Any())) LineOf(p, "Hier erscheinen deine gespeicherten Folgen, Mitgliedschaften und Termine.");
    }

    void Shopping(JToken[] recipes) => Go("Einkaufsliste", p =>
    {
        Header(p, "Einkaufsliste", "Die Mengen berücksichtigen deine Portionen und die noch offenen Zutaten.");
        var options = Card(p);
        var included = recipes.Select(x => Check(options, x.Title() + "  ·  " + x.S("servings") + " Portionen", true)).ToArray();
        var checkedItems = new HashSet<string>();
        var list = Card(p);
        void Draw()
        {
            list.Children.Clear();
            var items = Guides.Shopping(recipes.Where((_, i) => included[i].IsChecked == true)).ToArray();
            foreach (var item in items)
            {
                var check = Check(list, item, checkedItems.Contains(item));
                check.Checked += (_, _) => checkedItems.Add(item);
                check.Unchecked += (_, _) => checkedItems.Remove(item);
            }
            Put(list, Btn("Offene Zutaten kopieren", () =>
            {
                var lines = items.Where(x => !checkedItems.Contains(x)).Select(x => "• " + x).ToArray();
                if (lines.Length == 0) return;
                Clipboard.SetText(string.Join(Environment.NewLine, lines)); status.Text = "Einkaufsliste kopiert";
            }, true));
        }
        foreach (var check in included) check.Click += (_, _) => Draw();
        Draw();
        return Task.CompletedTask;
    });

    void EpisodePhoto(Page p, Panel box, string media, int height)
    {
        if (Guid.TryParse(media, out _)) Photo(p, box, "/v1/images/" + Id(media) + "/display", height);
    }
    void Episodes(string handle) => Go("Folgen & Live", async p =>
    {
        Header(p, "Folgen & Live", "@" + handle);
        var items = (await Get(p, "/episodes/index?handle=" + Id(handle))).Rows();
        if (!items.Any()) LineOf(p, "Noch keine veröffentlichten Folgen.");
        var grid = Put(p, Row());
        foreach (var item in items.OrderByDescending(x => x.Flag("live")))
        {
            var box = Card(grid, 320);
            EpisodePhoto(p, box, item.S("cover"), 157);
            if (item.S("sponsor") != "") LineOf(box, "Werbung  ·  " + item.S("sponsor"), 13, true, Muted);
            LineOf(box, item.Title(), 19, true);
            Put(box, Btn(item.Flag("live") ? "Jetzt live" : "Folge öffnen", () => Episode(handle, Id(item.S("id"))), true));
        }
    });
    void Episode(string handle, string id) => Go("Folge", async p =>
    {
        p.MaxWidth = 790;
        var path = "/episodes/read?handle=" + Id(handle) + "&id=" + Id(id);
        var data = await Get(p, path);
        var episode = data.Obj("episode"); var content = episode.Obj("content"); var saved = data.Obj("progress");
        var hero = Card(p);
        EpisodePhoto(p, hero, content.S("cover"), 256);
        Header(hero, content.Title(), (episode.Flag("live") ? "●  Jetzt live   ·   " : "") + data.S("creator"));
        if (episode.S("sponsor") != "") LineOf(hero, "Werbung  ·  " + episode.S("sponsor"), 14, true, Muted);
        if (content.S("intro") != "") LineOf(hero, content.S("intro"), 16);
        if (data["challenge"] is JObject goal) LineOf(hero, "Community-Ziel   " + goal.N("count") + " / " + goal.N("goal"), 16, true, Blue);
        var links = Put(hero, Row());
        Put(links, Btn("Link kopieren", () => Clipboard.SetText(Origin + "/c/" + handle + "/serie/" + id)));
        if (data.S("extra") != "") Put(links, Btn("Zum Beitrag", () => Post(handle, data.S("extra"))));
        if (content.S("replay") != "") Put(links, Btn("Replay-Link kopieren", () => Clipboard.SetText(Secure(content.S("replay")).AbsoluteUri)));
        if (data.Rows("offers").Any()) Put(links, Btn("Angebote", () => Creator(handle, "Angebote")));
        if (content.Rows("choices").Count >= 2)
        {
            var poll = Card(p);
            void Poll(JObject current)
            {
                poll.Children.Clear();
                var item = current.Obj("episode"); var info = item.Obj("content");
                Section(poll, info.S("question"));
                var votes = item.Rows("votes");
                for (int i = 0; i < info.Rows("choices").Count; i++)
                {
                    var index = i;
                    var label = info.Rows("choices")[i].S() + (votes.Count > i ? "   ·   " + votes[i].S() : "");
                    var chosen = current.S("choice") != "" && current.N("choice") == i;
                    if (info.Flag("closed") || item.Flag("ended") || current.S("choice") != "") LineOf(poll, (chosen ? "✓   " : "") + label, 15, chosen, chosen ? Blue : Ink);
                    else Put(poll, Do(label, async () =>
                    {
                        if (!Member()) return;
                        await api.Send("/episodes/vote", "POST", new { id, version = item.N("version"), choice = index }, p.Token);
                        Poll(await Get(p, path));
                    }));
                }
                Put(poll, Do("Ergebnis aktualisieren", async () => Poll(await Get(p, path))));
            }
            Poll(data);
        }
        var guide = Card(p);
        var recipe = content.S("field") == "cooking";
        Section(guide, recipe ? "Zutaten" : "Schritt für Schritt");
        if (saved.Flag("changed")) LineOf(guide, "Diese Folge hat sich geändert. Prüfe die aktualisierten Schritte vor dem Speichern.", 14, true, Blue);
        var original = Math.Max(1, content.N("servings"));
        var count = saved.N("servings") > 0 ? saved.N("servings") : original;
        var portions = recipe ? Pick(guide, "Portionen", Enumerable.Range(1, 50).Select(n => n == 1 ? "1 Portion" : n + " Portionen"), count - 1) : null;
        var steps = content.Rows("steps");
        var completed = saved.Rows("done").Select(x => x.Value<int>()).ToArray();
        var checkedSteps = new List<CheckBox>();
        var counter = LineOf(guide, "", 14, true, Blue);
        void Progress() { counter.Text = steps.Count == 0 ? "" : checkedSteps.Count(x => x.IsChecked == true) + " von " + steps.Count + " erledigt"; }
        for (int i = 0; i < steps.Count; i++)
        {
            var step = steps[i];
            EpisodePhoto(p, guide, step.S("image"), 182);
            var check = Check(guide, step.Title(), completed.Contains(i)); checkedSteps.Add(check);
            check.Click += (_, _) => Progress();
            var amount = step.Value<decimal>("amount");
            if (amount > 0)
            {
                var qty = LineOf(guide, "", 15, true, Blue);
                void SetQuantity() => qty.Text = Guides.Quantity(amount * count / original, step.S("unit"));
                SetQuantity();
                if (portions != null) portions.SelectionChanged += (_, _) => { count = portions.SelectedIndex + 1; SetQuantity(); };
            }
            if (step.S("note") != "") LineOf(guide, step.S("note"));
            if (step.S("link") != "") Put(guide, Btn("Link zum Schritt kopieren", () => Clipboard.SetText(Secure(step.S("link")).AbsoluteUri)));
        }
        Progress();
        if (user == null) { Put(guide, Btn("Zum Speichern anmelden", () => SignIn(), true)); return; }
        LineOf(guide, "Geplant für", 14, true);
        var date = Put(guide, new DatePicker { MaxWidth = 252, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(0, 0, 0, 16) });
        if (DateTime.TryParseExact(saved.S("planned_on"), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day)) date.SelectedDate = day;
        var note = Input(guide, "Private Notiz", saved.S("note"), 3, 500);
        var tools = Put(guide, Row()); var revision = saved.N("revision");
        Put(tools, Do("Im Fan-Pass speichern", async () =>
        {
            var done = Enumerable.Range(0, steps.Count).Where(i => checkedSteps[i].IsChecked == true).ToArray();
            var progress = Guides.Progress(episode, revision, done, portions == null ? count : portions.SelectedIndex + 1, date.SelectedDate, note.Text);
            var result = await api.Send("/episodes/progress", "POST", progress, p.Token);
            revision = result.Obj("progress").N("revision");
            status.Text = "Dein Plan wurde gespeichert.";
        }, true));
        Put(tools, Btn("Mein Fan-Pass", () => Records("Fan-Pass", "/me/fan-pass")));
    });
}
