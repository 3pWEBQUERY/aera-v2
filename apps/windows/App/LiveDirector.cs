using System;
using System.Linq;
using System.Windows;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    void LiveDirector() => Go("Live-Regie", async p =>
    {
        var desk = await Get(p, "/episodes/studio?view=remote");
        var ready = desk.Flag("stream") && desk.Flag("online");
        var panel = desk.Obj("panel");
        var items = desk.Rows("items");
        var current = items.FirstOrDefault(x => x.Flag("live"));
        Header(p, "Live-Regie", ready ? "@" + desk.S("handle") : desk.Flag("online") ? "Aktiviere die Stream-Werkzeuge im Studio." : "Veröffentliche zuerst deine Creator-Seite.");
        var toolbar = Put(p, Row());
        Put(toolbar, Btn("Aktualisieren", Reload));
        if (ready)
        {
            var english = Check(toolbar, "Englisch");
            var light = Check(toolbar, "Helle Ansicht");
            Put(toolbar, Btn("OBS-Quelle kopieren", () =>
            {
                Clipboard.SetText(Origin + "/stream-shop/" + Id(desk.S("handle")) + "?view=community&lang=" + (english.IsChecked == true ? "en" : "de") + "&theme=" + (light.IsChecked == true ? "light" : "dark"));
                status.Text = "Adresse für OBS kopiert";
            }));
        }
        if (!items.Any()) LineOf(p, "Keine startbereite oder laufende Folge.");
        foreach (var item in items)
        {
            var id = item.S("id"); var version = item.N("version");
            var card = Card(p);
            if (item.Flag("live")) LineOf(card, "●   Jetzt live", 14, true, Blue);
            Header(card, item.Title(), item.S("sponsor") == "" ? "" : "Werbung  ·  " + item.S("sponsor"));
            var controls = Put(card, Row());
            if (!item.Flag("live"))
            {
                if (ready && current == null) Put(controls, Do("Live starten", async () =>
                {
                    if (Confirm("„" + item.Title() + "“ jetzt live starten?")) await Change("/episodes/control", "POST", new { id, version, action = "start" });
                }, true));
                continue;
            }
            Put(controls, Do("Live beenden", async () =>
            {
                if (Confirm("Diese Live-Folge jetzt beenden?")) await Change("/episodes/control", "POST", new { id, version, action = "end" });
            }));
            if (panel.S("id") != id) continue;
            var revision = panel.N("revision");
            var choices = item.Rows("choices"); var votes = item.Rows("votes");
            var poll = item.S("question") != "" && choices.Count >= 2;
            Section(card, "Im Stream anzeigen");
            var modes = Put(card, Row());
            foreach (var (mode, title) in new[] { ("episode", "Folge"), ("poll", "Abstimmung"), ("goal", "Community-Ziel"), ("", "Ausblenden") })
            {
                if (mode != "" && !ready || mode == "poll" && !poll || mode == "goal" && panel["challenge"] is not JObject) continue;
                Put(modes, Do(title, () => Change("/episodes/panel", "POST", new { id, version, revision, action = "display", mode = mode == "" ? null : mode }), panel.S("mode") == mode));
            }
            if (panel["challenge"] is JObject goal) LineOf(card, "Community-Ziel   " + goal.N("count") + " / " + goal.N("goal"), 16, true);
            if (!poll) continue;
            Section(card, item.S("question"));
            for (int i = 0; i < choices.Count; i++) LineOf(card, choices[i].S() + "   ·   " + (votes.Count > i ? votes[i].S() : "0") + " Stimmen");
            if (ready) Put(card, Do(item.Flag("closed") ? "Abstimmung öffnen" : "Abstimmung schliessen",
                () => Change("/episodes/panel", "POST", new { id, version, revision, action = "voting", closed = !item.Flag("closed") })));
        }
    });
}
