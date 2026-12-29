using System;
using System.Collections.Generic;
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
    void GroupSettings(JObject? info = null) => Go(info == null ? "Gruppe erstellen" : "Gruppeneinstellungen", p =>
    {
        var id = info.S("id");
        var creating = info == null;
        var admin = creating || info.Flag("admin");
        var path = "/inbox/groups" + (creating ? "" : "/" + Id(id));
        var box = Card(p);
        Header(box, creating ? "Neue Gruppe" : info.S("name"), info.S("creator"));
        if (admin)
        {
            var icons = new[] { "💬", "🎧", "🎮", "🎨", "📷", "🎵", "🌿", "⚽", "❤️", "⭐", "🚀", "📚" };
            var icon = Pick(box, "Symbol", icons, Math.Max(0, Array.IndexOf(icons, info.S("icon"))));
            var name = Input(box, "Name", info.S("name"), limit: 80);
            var description = Input(box, "Beschreibung", info.S("description"), 3, 400);
            var restricted = Check(box, "Nur die Administration darf schreiben", info.Flag("only_admins"));
            JObject Details()
            {
                if (name.Text.Trim().Length == 0) throw new InvalidDataException("Gib der Gruppe einen Namen.");
                return new JObject { ["name"] = name.Text.Trim(), ["description"] = description.Text.Trim(), ["icon"] = icon.SelectedItem.ToString(), ["only_admins"] = restricted.IsChecked == true };
            }
            if (!creating) Put(box, Do("Änderungen speichern", async () =>
            {
                var changes = Details(); changes["action"] = "settings";
                await api.Send(path, "PATCH", changes, p.Token); Back();
            }, true));
            var invite = Card(p);
            Header(invite, "Kontakte einladen");
            var query = Input(invite, "Name", limit: 80);
            var matches = new StackPanel();
            var selected = Put(invite, Row());
            var chosen = new Dictionary<string, string>();
            async Task Find()
            {
                var contacts = await Get(p, Param(Param("/inbox/contacts", "group", id), "q", query.Text.Trim()));
                matches.Children.Clear();
                foreach (var person in contacts.Rows())
                {
                    var label = person.S("name") == "" ? "Mitglied" : person.S("name");
                    var key = Id(person.S("id"));
                    Put(matches, Btn("＋  " + label, () =>
                    {
                        if (chosen.ContainsKey(key)) return;
                        chosen.Add(key, label);
                        Button? remove = null;
                        remove = Btn(label + "  ×", () => { chosen.Remove(key); selected.Children.Remove(remove); });
                        Put(selected, remove);
                    }));
                }
                if (contacts.Rows().Count == 0) LineOf(matches, "Keine passenden Kontakte.");
            }
            var actions = Put(invite, Row());
            var find = Put(actions, Do("Suchen", Find)); Enter(query, find);
            Put(actions, Do(creating ? "Erstellen und einladen" : "Einladen", async () =>
            {
                if (chosen.Count == 0) throw new InvalidDataException("Wähle mindestens einen Kontakt.");
                var fields = creating ? Details() : new JObject { ["action"] = "invite" };
                fields["users"] = new JArray(chosen.Keys);
                if (!Confirm("Diese Kontakte zur Gruppe einladen?\n" + string.Join(", ", chosen.Values))) return;
                var result = await api.Send(path, creating ? "POST" : "PATCH", fields, p.Token);
                if (creating) Conversation(Id(result.S("id")), true, replace: true); else Back();
            }, true));
            Put(invite, matches);
        }
        else
        {
            LineOf(box, info.S("description"));
            Put(box, Do(info.Flag("muted") ? "Benachrichtigungen aktivieren" : "Stummschalten", async () =>
            {
                await api.Send(path, "PATCH", new { action = "mute", muted = !info.Flag("muted") }, p.Token); Back();
            }));
            Put(box, Do("Gruppe verlassen", async () =>
            {
                if (!Confirm("Gruppe verlassen? Danach hast du keinen Zugriff mehr auf die Unterhaltung.")) return;
                await api.Send(path, "PATCH", new { action = "leave" }, p.Token); Inbox();
            }));
        }
        if (!creating)
        {
            var members = Card(p); Header(members, "Teilnehmende");
            foreach (var person in info.Rows("members"))
            {
                var row = Put(members, Row());
                var name = person.S("name") == "" ? "Mitglied" : person.S("name");
                LineOf(row, name + (person.Flag("pending") ? "  ·  Eingeladen" : "") + "   ", 15, true);
                if (admin && person.S("id") != "" && !person.Flag("me")) Put(row, Do("Entfernen", async () =>
                {
                    if (!Confirm(name + " aus der Gruppe entfernen?")) return;
                    await api.Send(path, "PATCH", new { action = "remove", user_id = person.S("id") }, p.Token); Back();
                }));
            }
        }
        return Task.CompletedTask;
    });

    void MessageOptions(Page p, Panel box, JToken row, Identity key, JObject room, string path, string? group, bool writable, bool moderator, JArray attachments, string body, Func<Task> refresh)
    {
        var values = new List<string>();
        var mine = "";
        foreach (var r in row.Rows("reactions"))
        {
            string emoji;
            try { emoji = r.S("seal") == "" ? r.S("emoji") : key.Reaction(r, row.S("id"), room, group); }
            catch { continue; }
            if (!Identity.Reactions.Contains(emoji)) continue;
            values.Add(emoji);
            if (group != null ? r.Flag("mine") : r.Flag("from_creator") == room.Flag("admin")) mine = emoji;
        }
        if (values.Count > 0) LineOf(box, string.Join("  ", values.GroupBy(x => x).Select(g => g.Key + (g.Count() > 1 ? " " + g.Count() : ""))), 16);
        var controls = Put(box, Row());
        if (writable)
        {
            var reactions = Row();
            async Task React(string? emoji)
            {
                var patch = new JObject { ["seal"] = emoji == null ? null : key.React(emoji, room, group, row) };
                if (group != null)
                {
                    patch["action"] = "react"; patch["seq"] = row.N("seq");
                    await api.Send(path, "PATCH", patch, p.Token);
                }
                else await api.Send(path + "/messages/" + Id(row.S("id")) + "/reaction", "PUT", patch, p.Token);
                await refresh();
            }
            foreach (var emoji in Identity.Reactions) Put(reactions, Do(emoji, () => React(emoji), mine == emoji));
            if (mine != "") Put(reactions, Do("Entfernen", () => React(null)));
            Put(controls, new Expander { Header = "Reagieren", Content = reactions, MaxWidth = 318, Margin = new Thickness(0, 4, 8, 8) });
            if (group != null && row.Flag("mine") && row.S("seal") != "" && row.Obj("sender").S("kid") == key.Kid)
                Put(controls, Btn("Bearbeiten", () => Go("Nachricht bearbeiten", edit =>
                {
                    var field = Input(edit, "Nachricht", body, 5, 2000);
                    Put(edit, Do("Speichern", async () =>
                    {
                        var seal = key.Edit(field.Text.Trim(), room, group, row, attachments);
                        await api.Send(path, "PATCH", new { action = "edit", seq = row.N("seq"), seal }, edit.Token);
                        Back();
                    }, true));
                    return Task.CompletedTask;
                })));
        }
        if (group != null && (row.Flag("mine") || moderator))
            Put(controls, Do("Löschen", async () =>
            {
                if (!Confirm("Diese Nachricht für alle löschen?")) return;
                await api.Send(path, "PATCH", new { action = "delete", seq = row.N("seq") }, p.Token); await refresh();
            }));
    }
}
