using System;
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
    static JArray Blocks(string text) => JArray.FromObject(new[] { new { kind = "paragraph", content = new { text = text.Trim() } } });
    async Task Forums(Page p, string handle, bool chat)
    {
        var path = "/creators/" + Id(handle) + "/forums";
        await Pages(p, path + (chat ? "?kind=chat" : ""), forum =>
        {
            var box = Card(p); LineOf(box, forum.Title(), 18, true); LineOf(box, forum.S("description"));
            if (!forum.Flag("can_read")) { LineOf(box, "Für diesen Bereich brauchst du Zugang.", 13, true, Muted); return; }
            Put(box, Btn(chat ? "Zum Chat" : "Themen ansehen", () =>
            {
                if (chat) Chat(forum, handle); else Threads(forum, path);
            }, true));
        });
    }
    void Threads(JToken forum, string root) => Go(forum.Title(), async p =>
    {
        var path = "/forums/" + Id(forum.S("id")) + "/threads"; Header(p, forum.Title(), forum.S("description"));
        if (forum.Flag("can_thread"))
        {
            var box = new StackPanel(); Put(p, new Expander { Header = "Neues Thema", Content = box, Margin = new Thickness(0, 8, 0, 20) });
            var title = Input(box, "Titel", "", 1, 160); var body = Input(box, "Beitrag", "", 5);
            Put(box, Do("Veröffentlichen", () => Change(path, "POST", new { type = "text", title = title.Text.Trim(), blocks = Blocks(body.Text) }), true));
        }
        await Pages(p, path, t =>
        {
            var box = Card(p); LineOf(box, t.Title(), 18, true); LineOf(box, t.Obj("author").Title() + "   ·   " + DateText(t.S("created_at")), 13, false, Muted);
            Put(box, Btn("Thema öffnen", () => Thread(root + "/" + Id(forum.S("slug")) + "/threads/" + Id(t.S("slug")))));
        });
    });
    void Thread(string url) => Go("Thema", async p =>
    {
        var data = await Get(p, url); var t = data.Obj("thread"); var id = Id(t.S("id")); var path = "/threads/" + id;
        var box = Card(p); Header(box, t.Title(), t.Obj("author").Title()); LineOf(box, t.Body(), 16);
        var row = Put(box, Row());
        if (user != null)
        {
            foreach (var score in new[] { 1, -1 }) Put(row, Do(score == 1 ? "▲" : "▼", () => Change("/votes", "PUT", new { thread_id = id, value = t.N("vote") == score ? 0 : score }), t.N("vote") == score));
            Put(row, Do(t.Flag("saved") ? "Nicht mehr merken" : "Merken", () => Change(path + "/subscription", "PUT", new { saved = !t.Flag("saved") })));
            Put(row, Do(t.Flag("following") ? "Entfolgen" : "Folgen", () => Change(path + "/subscription", "PUT", new { following = !t.Flag("following") })));
        }
        await Comments(p, path + "/comments", true);
    });
    async Task Comments(Page p, string path, bool forum)
    {
        Section(p, "Kommentare");
        var data = await Get(p, path); var viewer = data.Obj("viewer");
        void Editor(Panel host, string? parent = null)
        {
            var name = viewer.Flag("needs_name") ? Input(host, "Öffentlicher Name", "", 1, 80) : null;
            var field = Input(host, parent == null ? "Kommentar schreiben" : "Antwort", "", 3, 2000);
            var ids = new JArray(); var buttons = Put(host, Row());
            if (!forum) Put(buttons, Do("Foto anhängen …", async () =>
            {
                if (ids.Count >= 4) throw new InvalidDataException("Maximal vier Bilder.");
                var id = await Upload(p, "community", Id(path.Split('/')[2]));
                if (id != null) { ids.Add(id); LineOf(host, "Bild " + ids.Count + " angehängt"); }
            }));
            Put(buttons, Do("Senden", async () =>
            {
                var body = new JObject();
                if (forum) body["blocks"] = Blocks(field.Text); else body["body"] = field.Text.Trim();
                if (parent != null) body["parent_id"] = parent;
                if (name != null) body["author_name"] = name.Text.Trim();
                if (ids.Count > 0) body["media_ids"] = ids;
                await Change(path, "POST", body);
            }, true));
        }
        if (user == null) Put(p, Btn("Zum Kommentieren anmelden", () => SignIn())); else Editor(Card(p));
        void Show(JObject result)
        {
            foreach (var c in result.Rows())
            {
                var box = Card(p); if (c.S("parent_id") != "") box.Margin = new Thickness(25, 0, 0, 0);
                LineOf(box, (c.Obj("author").Title() != "" ? c.Obj("author").Title() : c.S("author_name")) + "   ·   " + DateText(c.S("created_at")), 13, true, Muted);
                LineOf(box, forum ? c.Body() : c.S("body"), 15);
                foreach (var media in c.Rows("media")) Media(p, box, media);
                if (user == null || c.S("id") == "") continue;
                var row = Put(box, Row()); var id = Id(c.S("id")); var sub = "/comments/" + id;
                if (!forum)
                {
                    foreach (var emoji in new[] { "❤️", "👍", "👏" })
                    {
                        var r = c.Rows("reactions").FirstOrDefault(x => x.S("emoji") == emoji); var mine = r.Flag("mine");
                        Put(row, Do(emoji + " " + r.S("count"), () => Change(sub + "/reaction" + (mine ? "?emoji=" + Q(emoji) : ""), mine ? "DELETE" : "PUT", mine ? null : new { emoji }), mine));
                    }
                    if (c.Flag("mine"))
                    {
                        Put(row, Btn("Bearbeiten", () =>
                        {
                            var edit = Input(box, "Änderung", c.S("body"), 3, 2000);
                            Put(box, Do("Speichern", () => Change(sub, "PATCH", new { body = edit.Text.Trim() })));
                        }));
                        Put(row, Do("Löschen", async () => { if (Confirm("Kommentar löschen?")) await Change(sub, "DELETE"); }));
                    }
                }
                var reply = Put(box, new StackPanel { Visibility = Visibility.Collapsed });
                Put(row, Btn("Antworten", () => { if (reply.Children.Count == 0) Editor(reply, id); reply.Visibility = reply.IsVisible ? Visibility.Collapsed : Visibility.Visible; }));
            }
            if (result.S("next_cursor") != "")
            {
                Button? more = null; more = Do("Weitere Kommentare", async () =>
                {
                    var next = await Get(p, Param(path, "cursor", result.S("next_cursor"))); p.Children.Remove(more); Show(next);
                }); Put(p, more);
            }
        }
        Show(data);
    }
}
