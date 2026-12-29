using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    static readonly Dictionary<string, string> Topics = new Dictionary<string, string>{
        {"","Alle Themen"},{"streamer","Streaming"},{"gaming","Gaming"},{"video","Video"},{"podcast","Podcast"},
        {"music","Musik"},{"art","Kunst"},{"photography","Fotografie"},{"education","Bildung"},{"writing","Schreiben"},
        {"fitness","Fitness"},{"coaching","Coaching"},{"community","Community"}
    };
    static string Topic(string id) => Topics.TryGetValue(id, out var name) ? name : id;
    async Task Pages(Page p, string path, Action<JToken> render, string empty = "Noch keine Einträge.", Panel? host = null)
    {
        var place = host ?? p; var more = Btn("Mehr laden", () => { });
        async Task Load(string cursor)
        {
            var data = await Get(p, Param(path, "cursor", cursor));
            var rows = data.Rows();
            if (cursor == "" && rows.Count == 0) LineOf(place, empty, 15, false, Muted);
            place.Children.Remove(more);
            foreach (var item in rows) render(item);
            var next = data.S("next_cursor");
            if (next != "" && next != cursor) { more = Do("Mehr laden", () => Load(next)); Put(place, more); }
        }
        await Load("");
    }
    void Creator(string handle, string tab = "Beiträge", string query = "", string filter = "", string preview = "", string sort = "newest", string tag = "") =>
        Go("@" + handle, async p =>
        {
            var path = "/creators/" + Id(handle);
            var data = await Get(p, path + preview);
            p.MaxWidth = 820;
            var c = data.Obj("creator"); Banner(p, p, c, data);
            var intro = Put(p, new StackPanel { Margin = new Thickness(12, 10, 12, 7) });
            Header(intro, c.Title(), "@" + handle);
            if (c.S("bio") != "") LineOf(intro, c.S("bio"), 16);
            var links = Put(intro, Row());
            if (preview == "")
            {
                var follow = Follow(c); follow.Margin = new Thickness(0, 0, 8, 8); Put(links, follow);
                if (data.Flag("messages_enabled")) Put(links, Btn("Nachricht", () => Compose(c)));
                Put(links, Btn("Profil-Link kopieren", () => Clipboard.SetText(Origin + "/c/" + handle)));
            }
            else LineOf(intro, "Vorschau", 14, true, Blue);
            var tabs = Put(p, Row());
            void Tab(string text) => Put(tabs, Chip(text, tab == text, () => Creator(handle, text, preview: preview)));
            Tab("Beiträge"); Tab("Sammlungen"); Tab("Angebote"); Tab("Über mich");
            if (preview == "")
            {
                if (data.Flag("forum_enabled")) Tab("Forum");
                if (data.Flag("chat_enabled")) Tab("Chat");
                Put(tabs, Btn("Folgen & Live", () => Episodes(handle)));
            }
            if (tab == "Angebote") { Offers(p, data); return; }
            if (tab == "Über mich") { Describe(p, data.Obj("page")); return; }
            if (tab == "Sammlungen")
            {
                await Pages(p, path + "/collections" + preview, x =>
                {
                    var card = Card(p); LineOf(card, x.Title(), 18, true); LineOf(card, x.S("description"));
                    Put(card, Btn("Beiträge anzeigen", () => Creator(handle, "Beiträge", "", x.S("id"), preview)));
                }); return;
            }
            if (tab == "Forum" || tab == "Chat") { await Forums(p, handle, tab == "Chat"); return; }
            var field = SearchField(p, "Beiträge suchen", query, 120);
            var find = Put(p, Row());
            foreach (var (key, title) in new[] { ("newest", "Neueste"), ("oldest", "Älteste"), ("popular", "Beliebt") })
                Put(find, Chip(title, key == sort, () => Creator(handle, tab, field.Text.Trim(), filter, preview, key, tag)));
            var search = IconButton("\uE721", "Suchen", () => Creator(handle, tab, field.Text.Trim(), filter, preview, sort, tag)); Put(find, search); Enter(field, search);
            if (tag != "" || query != "" || filter != "") Put(find, Btn((tag != "" ? "#" + tag : "Filter") + "  ×", () => Creator(handle, preview: preview)));
            var posts = Param(Param(path + "/posts" + preview, "query", query), "collection", filter);
            await Pages(p, Param(Param(posts, "sort", sort), "tag", tag), x => PostCard(p, x, c, false, preview));
        });
    void Feed() => Go("Übersicht", async p =>
    {
        p.MaxWidth = 786; Put(p, Wordmark(29, Ink));
        var creators = await Get(p, "/library/creators");
        var strip = new StackPanel { Orientation = Orientation.Horizontal };
        if (creators.Rows().Count > 0)
        {
            Put(p, new ScrollViewer { Content = strip, HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, VerticalScrollBarVisibility = ScrollBarVisibility.Disabled, Margin = new Thickness(0, 13, 0, 6) });
            foreach (var row in creators.Rows())
            {
                var creator = row["creator"] as JObject ?? (JObject)row;
                var column = new StackPanel { Width = 89 }; var avatar = Avatar(p, column, creator, 59);
                avatar.HorizontalAlignment = HorizontalAlignment.Center; avatar.Margin = new Thickness(0, 4, 0, 6);
                var label = Put(column, Txt(creator.Title(), 12, true)); label.TextAlignment = TextAlignment.Center; label.TextTrimming = TextTrimming.CharacterEllipsis; label.TextWrapping = TextWrapping.NoWrap;
                Put(strip, Plain(creator.Title(), () => Creator(creator.S("handle")), column));
            }
        }
        Section(p, "Neue Beiträge");
        await Pages(p, "/feed?limit=10", x => PostCard(p, x.Obj("post"), x.Obj("creator")), "Hier erscheinen neue Beiträge der Creator, denen du folgst.");
        var more = Put(p, new DockPanel()); DockIt(more, Plain("Alle entdecken", () => Discover()), Dock.Right); Section(more, "Für dich");
        var suggested = await Get(p, "/creators?suggested=true&limit=6"); var grid = CreatorGrid(p, false);
        foreach (var creator in suggested.Rows()) CreatorCard(p, grid, creator, false);
    }, true);
    void PostCard(Page p, JToken post, JObject creator, bool identity = true, string preview = "")
    {
        var handle = creator.S("handle"); var box = Put(p, new StackPanel { Margin = new Thickness(0, 16, 0, 0) });
        var date = DateText(post.S("published_at"));
        if (identity)
        {
            var row = new DockPanel { Margin = new Thickness(2, 0, 2, 12) };
            var icon = Avatar(p, row, creator, 42); icon.Margin = new Thickness(0, 0, 11, 0);
            var who = Put(row, new StackPanel()); Put(who, Txt(creator.Title(), 16, true)); Put(who, Txt(date, 13, false, Muted));
            Put(box, Plain(creator.Title(), () => Creator(handle), row));
        }
        else LineOf(box, (post.Flag("pinned") ? "Angeheftet  ·  " : "") + date, 13, false, Muted);
        var image = post.Rows("media").FirstOrDefault(x => x.S("kind") == "image");
        if (image != null && post.Flag("has_access")) Photo(p, box, "/v1/images/" + Id(image.S("id")) + "/display", 340);
        else if (post.Obj("locked").Rows("blurred_images").FirstOrDefault() is JObject blurred) Photo(p, box, blurred.S("url"), 215);
        if (post.S("sponsor_name") != "") LineOf(box, "Anzeige · " + post.S("sponsor_name"), 14, true);
        LineOf(box, post.S("title"), 22, true);
        var text = post.Flag("has_access") ? post.Body() : post.S("excerpt");
        if (text != "")
        {
            var copy = LineOf(box, text, 16, false, Muted); copy.LineHeight = 23; copy.MaxHeight = 94; copy.TextTrimming = TextTrimming.CharacterEllipsis;
            if (text.Length > 160)
            {
                Button? toggle = null; toggle = Plain("Weiterlesen", () => { var expand = copy.MaxHeight == 94; copy.MaxHeight = expand ? double.PositiveInfinity : 94; toggle!.Content = expand ? "Weniger anzeigen" : "Weiterlesen"; }); Put(box, toggle);
            }
        }
        var tags = Put(box, Row());
        foreach (var tag in post.Rows("tags"))
        {
            var link = Plain("#" + tag.S(), () => Creator(handle, preview: preview, tag: tag.S())); link.Margin = new Thickness(0, 6, 16, 7); Put(tags, link);
        }
        if (preview == "")
        {
            var links = Put(box, Row());
            var open = Plain(post.Flag("has_access") ? "Beitrag lesen   →" : "Zugang ansehen   →", () => Post(handle, post.S("slug"))); open.Padding = new Thickness(0, 10, 20, 10); Put(links, open);
            if (post.S("comment_count") != "") Put(links, Plain(post.S("comment_count") + " Kommentare", () => Post(handle, post.S("slug"))));
        }
        Put(box, new Border { Background = Brush(Line), Height = 1, Margin = new Thickness(0, 10, 0, 1) });
    }
    static string PostPath(string handle, string slug) => "/creators/" + Id(handle) + "/posts?slug=" + Id(slug);
    void Post(string handle, string slug) => Go("Beitrag", async p =>
    {
        var result = await Get(p, PostPath(handle, slug));
        if (!(result.Rows().FirstOrDefault() is JObject post)) throw new InvalidDataException("Dieser Beitrag ist nicht verfügbar.");
        var box = Card(p); Header(box, post.Title(), "@" + handle + "   ·   " + DateText(post.S("published_at")));
        var links = Put(box, Row());
        Add(links, Btn("Profil", () => Creator(handle)), Btn("Link kopieren", () => Clipboard.SetText(Origin + "/c/" + handle + "/beitrag/" + slug)));
        var id = Id(post.S("id")); var path = "/posts/" + id;
        var price = PostPrice(post);
        var owner = post.S("creator_id");
        if (price != null && post.Obj("offer").Flag("giftable"))
            Put(links, Btn("Beitrag verschenken", () => Gift(owner, post, price.S("currency"), false)));
        foreach (var b in post.Rows("blocks"))
        {
            var text = b.Obj("content").S("text"); if (text == "") continue;
            LineOf(box, text, b.S("kind") == "heading" ? 21 : 16, b.S("kind") == "heading");
        }
        if (!post.Flag("has_access"))
        {
            LineOf(box, post.Obj("locked").S("message") != "" ? post.Obj("locked").S("message") : "Für den vollständigen Beitrag brauchst du Zugang.");
            Put(box, Btn("Angebote öffnen", () => Creator(handle, "Angebote"), true));
            var cheapest = post.Obj("locked").Obj("cheapest_offer");
            if (cheapest.S("kind") == "tier" && cheapest.Obj("price").S("id") != "")
            {
                var tier = new JObject { ["id"] = cheapest.S("tier_id"), ["title"] = "Mitgliedschaft bei @" + handle };
                Offer(box, owner, "tier", tier, new JArray(cheapest.Obj("price")));
            }
            if (price != null)
            {
                var hours = post.Obj("offer").N("access_hours");
                var label = hours > 0 ? "Für " + hours + " Stunden mieten" : "Einzeln kaufen";
                Put(box, Do(label + "  ·  " + (price.Money() == "" ? "Preis prüfen" : price.Money()), async () =>
                {
                    if (!Member()) return;
                    var chosen = price;
                    if (chosen.Money() == "")
                    {
                        var quote = await api.Send("/checkout/quote", "POST", new { creator_id = Id(owner), item = new { kind = "post", id }, currency = price.S("currency"), age_confirmed = false, withdrawal_waiver = false }, p.Token);
                        chosen = PostPrice(post, quote)!;
                    }
                    Purchase(owner, "post", post, chosen);
                }, true));
            }
            return;
        }
        if (post.S("link_url") != "") Put(box, Btn("Link kopieren", () => Clipboard.SetText(Secure(post.S("link_url")).ToString())));
        foreach (var media in post.Rows("media")) Media(p, box, media);
        if (post["poll"] is JObject poll)
        {
            Section(box, poll.S("question")); var choices = new Dictionary<string, CheckBox>();
            foreach (var option in poll.Rows("options"))
            {
                var cb = Check(box, option.S("label") + "   " + option.S("votes"), poll.Rows("my_option_ids").Values<string>().Contains(option.S("id")));
                choices.Add(option.S("id"), cb);
                cb.Checked += (_, _) => { if (!poll.Flag("multiple_choice")) foreach (var other in choices.Values.Where(x => x != cb)) other.IsChecked = false; };
            }
            Put(box, Do("Abstimmen", async () => { if (Member()) await Change(path + "/vote", "PUT", new { option_ids = choices.Where(x => x.Value.IsChecked == true).Select(x => x.Key).ToArray() }); }));
        }
        var reactions = Put(box, Row());
        foreach (var emoji in new[] { "❤️", "👏", "🔥", "😂", "😮" })
        {
            var reaction = post.Rows("reactions").FirstOrDefault(x => x.S("emoji") == emoji); var mine = reaction.Flag("mine");
            Put(reactions, Do(emoji + " " + reaction.S("count"), async () =>
            {
                if (Member()) await Change(path + "/reaction" + (mine ? "?emoji=" + Q(emoji) : ""), mine ? "DELETE" : "PUT", mine ? null : new { emoji });
            }, mine));
        }
        if (user != null)
        {
            var saved = (await Get(p, "/library/reading-list?post_id=" + id)).Rows().Any(x => x.S("id") == id);
            Put(links, Do(saved ? "Aus Leseliste entfernen" : "Für später merken", async () =>
            {
                await api.Send("/library/reading-list/" + id, saved ? "DELETE" : "PUT", ct: p.Token);
                SavePost(post, handle, saved); Reload();
            }));
            if (saved) SavePost(post, handle, false);
        }
        if (post.Flag("comments_enabled")) await Comments(p, path + "/comments", false);
    });
    void Library(bool saved = false, string query = "", string kind = "")
    {
        if (!Member()) return;
        Go(saved ? "Leseliste" : "Bibliothek", async p =>
        {
            Header(p, saved ? "Leseliste" : "Bibliothek", saved ? "Geöffnete, gemerkte Beiträge werden als Text auf diesem Gerät gesichert." : "Deine freigeschalteten Beiträge, Kurse und Produkte");
            var actions = Put(p, Row());
            if (saved) Put(actions, Btn("Offline lesen", () => Go("Offline lesen", s => { Offline(s); return Task.CompletedTask; })));
            else
            {
                var find = Input(actions, "", query, 1, 100); find.Width = 173;
                var codes = new[] { "", "post", "course", "product" };
                var type = Pick(actions, "Inhalt", new[] { "Alle Inhalte", "Beiträge", "Kurse", "Produkte" }, Array.IndexOf(codes, kind));
                var search = Btn("Suchen", () => Library(false, find.Text, codes[type.SelectedIndex]), true); Enter(find, search);
                Add(actions, search, Btn("Podcasts", () => Records("Podcasts", "/library/podcasts")), Btn("Meine Creator", () => Records("Meine Creator", "/library/creators")));
            }
            var known = new HashSet<string>();
            await Pages(p, saved ? "/library/reading-list" : Param(Param("/library", "query", query), "kind", kind), x =>
            {
                known.Add(x.S("id")); var box = Card(p); var c = x.Obj("creator");
                LineOf(box, x.Title(), 18, true); LineOf(box, c.Title() + "   ·   " + DateText(x.S("added_at")), 13, false, Muted);
                var row = Put(box, Row());
                Put(row, Btn("Öffnen", () =>
                {
                    var id = Id(x.S("id"));
                    if (x.S("kind") == "course") Course(id);
                    else if (x.S("kind") == "product") Records(x.Title(), "/products/" + id + "/delivery");
                    else Post(c.S("handle"), x.S("slug"));
                }, true));
                if (saved) Put(row, Do("Entfernen", async () =>
                {
                    await api.Send("/library/reading-list/" + Id(x.S("id")), "DELETE", ct: p.Token); SavePost(x, c.S("handle"), true); Reload();
                }));
            });
            if (saved) { var items = LocalPosts(); foreach (var key in items.Properties().Select(x => x.Name).ToArray()) if (!known.Contains(key)) items.Remove(key); WritePosts(items); }
        }, true);
    }
    JObject LocalPosts()
    {
        var local = Parse(Vault.Load("Library") ?? "{}");
        if (!api.SignedIn || api.Marker != local.S("session")) return new JObject();
        var items = local.Obj("items");
        foreach (var key in items.Properties().Where(x => !DateTimeOffset.TryParse(x.Value.S("at"), out var at) || at < DateTimeOffset.UtcNow.AddDays(-30)).ToArray()) key.Remove();
        return items;
    }
    void WritePosts(JObject items) => Vault.Save("Library", new JObject { ["session"] = api.Marker, ["items"] = items }.ToString(Newtonsoft.Json.Formatting.None));
    void SavePost(JToken post, string handle, bool remove)
    {
        var items = LocalPosts(); var id = Id(post.S("id"));
        if (remove || !post.Flag("has_access")) items.Remove(id);
        else items[id] = new JObject { ["title"] = post.Title(), ["handle"] = handle, ["at"] = DateTimeOffset.UtcNow.ToString("o"), ["text"] = post.Body() };
        WritePosts(items);
    }
    void Offline(Page p)
    {
        Header(p, "Offline-Leseliste", "Gespeicherte Texte bleiben bis zu 30 Tage auf diesem Gerät.");
        var local = LocalPosts(); WritePosts(local);
        if (local.Count == 0) LineOf(p, "Du hast noch keine Beiträge auf diesem Gerät gesichert.");
        foreach (var item in local.Properties().Reverse())
        {
            var post = item.Value; var c = Card(p); LineOf(c, post.Title(), 18, true); LineOf(c, "@" + post.S("handle"), 13, false, Muted);
            Put(c, new Expander { Header = "Lesen", Content = Txt(post.S("text"), 16) });
        }
        if (user == null) { Put(p, Btn("Verbindung erneut prüfen", () => SignIn())); Put(p, Do("Abmelden", Logout)); }
    }
}
