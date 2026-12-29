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
    void Chat(JToken forum, string handle, string before = "", string parent = "") => Go(forum.Title(), async p =>
    {
        Header(p, forum.Title(), parent == "" ? "Community-Chat" : "Antworten");
        var channel = "/chats/" + Id(forum.S("id"));
        var path = channel + "/messages";
        var query = Param(Param(path, "before", before), "parent_id", parent);
        var list = Put(p, new StackPanel());
        var generation = 0;
        async Task Refresh()
        {
            var turn = ++generation;
            var original = parent != "" ? await Get(p, path + "/" + Id(parent)) : null;
            var data = await Get(p, query);
            if (turn != generation) return;
            var atEnd = scroll.ScrollableHeight - scroll.VerticalOffset < 55;
            list.Children.Clear();
            if (original != null)
            {
                var header = Card(list);
                LineOf(header, original.Obj("author").Title(), 14, true, Blue);
                LineOf(header, original.Body());
                foreach (var media in original.Rows("media")) Media(p, header, media);
            }
            if (data.Flag("more") && data.Rows().Count > 0)
                Put(list, Btn("Ältere Nachrichten", () => Chat(forum, handle, data.Rows().First().S("id"), parent)));
            foreach (var x in data.Rows())
            {
                var c = Card(list);
                LineOf(c, x.Obj("author").Title() + "   ·   " + DateText(x.S("created_at")), 13, true, Muted);
                if (x.S("status") == "pending") LineOf(c, "Wartet auf Freigabe", 13, true, Muted);
                if (x.Body() != "") LineOf(c, x.Body(), 16);
                foreach (var media in x.Rows("media")) Media(p, c, media);
                var row = Put(c, Row());
                var reactions = x.Rows("reactions");
                foreach (var emoji in new[] { "👍", "❤️", "😂", "🎉", "😮", "😢", "🔥", "👏", "🙏", "👀" })
                {
                    var current = reactions.FirstOrDefault(v => v.S("emoji") == emoji);
                    Put(row, Do(emoji + (current == null ? "" : " " + current.S("count")), async () =>
                    {
                        if (!Member()) return;
                        await api.Send(path + "/" + Id(x.S("id")) + "/reactions", "PUT", new { emoji, on = !current.Flag("mine") }, p.Token);
                        await Refresh();
                    }, current.Flag("mine")));
                }
                if (parent == "") Put(row, Btn(x.N("reply_count") == 0 ? "Antworten" : "Antworten  ·  " + x.S("reply_count"), () => Chat(forum, handle, parent: x.S("id"))));
            }
            if (data.Rows().Count == 0) LineOf(list, "Noch keine Nachrichten.", 14, false, Muted);
            if (atEnd && before == "") scroll.ScrollToEnd();
            if (user != null && before == "" && parent == "" && IsActive)
                await api.Send(channel + "/read", "PUT", ct: p.Token);
        }
        if (before != "") Put(p, Btn("Aktuelle Nachrichten", () => Chat(forum, handle, parent: parent)));
        else if (forum.Flag("can_comment"))
        {
            var box = Card(p);
            var text = Input(box, parent == "" ? "Nachricht" : "Antwort", "", 2, 2000);
            var images = new JArray();
            var controls = Put(box, Row());
            var attachments = Put(box, Row());
            var send = Put(controls, Do("Senden", async () =>
            {
                var value = text.Text.Trim();
                if (value == "" && images.Count == 0) throw new InvalidDataException("Schreibe eine Nachricht oder wähle ein Bild.");
                if (!Member()) return;
                box.IsEnabled = false;
                try
                {
                    var payload = new JObject { ["blocks"] = value == "" ? new JArray() : Blocks(value), ["media_ids"] = images };
                    if (parent != "") payload["parent_id"] = parent;
                    await api.Send(path, "POST", payload, p.Token);
                    text.Clear(); images.Clear(); attachments.Children.Clear();
                    await Refresh(); scroll.ScrollToEnd();
                }
                finally { box.IsEnabled = true; }
            }, true));
            Put(controls, Do("Bild anhängen", async () =>
            {
                if (!Member()) return;
                if (images.Count >= 4) throw new InvalidDataException("Bis zu vier Bilder pro Nachricht sind möglich.");
                send.IsEnabled = false;
                try
                {
                    var id = await Upload(p, "community", forumId: forum.S("id"));
                    if (id == null) return;
                    images.Add(id);
                    Button? remove = null;
                    remove = Btn("Bild " + images.Count + " entfernen", () => { images.FirstOrDefault(x => x.S() == id)?.Remove(); attachments.Children.Remove(remove); });
                    Put(attachments, remove);
                }
                finally { send.IsEnabled = true; }
            }));
        }
        Put(p, Do("Aktualisieren", Refresh));
        await Refresh();
        if (before == "") _ = Watch(p, handle, x => x.S("type") == "chat" && x.S("forum_id") == forum.S("id"), Refresh);
    });
}
