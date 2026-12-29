using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;
namespace Ovateo;

internal sealed partial class Shell
{
    Grid Avatar(Page p, Panel host, JToken creator, int size)
    {
        var frame = Put(host, new Grid { Width = size, Height = size });
        var initials = string.Concat(creator.Title().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries).Take(2).Select(x => System.Globalization.StringInfo.GetNextTextElement(x))).ToUpperInvariant();
        var label = Txt(initials, Math.Max(12, size * .31), true, Blue); label.HorizontalAlignment = HorizontalAlignment.Center; label.VerticalAlignment = VerticalAlignment.Center;
        Put(frame, new Border { Background = Brush("#E7EEFF"), CornerRadius = new CornerRadius(size), Child = label });
        if (creator.Obj("avatar").S("url") != "")
        {
            var photo = Photo(p, frame, creator.Obj("avatar").S("url"), size); photo.CornerRadius = new CornerRadius(size); photo.Margin = new Thickness(0);
        }
        if (creator.Flag("online")) Put(frame, new Border { Width = 15, Height = 15, CornerRadius = new CornerRadius(9), BorderBrush = Brush(dark ? Surface : White), BorderThickness = new Thickness(2), Background = Brush("#34C759"), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Bottom, ToolTip = "Online" });
        return frame;
    }
    void Banner(Page p, Panel host, JToken creator, JObject? profile = null)
    {
        bool full = profile != null; int size = full ? 92 : 68, height = full ? 252 : 136, offset = full ? 45 : 26;
        var artwork = Put(host, new Grid { Height = height + offset, ClipToBounds = true });
        var url = creator.Obj("cover").S("url"); if (!full && url == "") url = creator.Obj("avatar").S("url");
        var cover = Photo(p, artwork, url, height);
        cover.CornerRadius = full ? new CornerRadius(15) : new CornerRadius(15, 15, 0, 0);
        cover.Margin = new Thickness(0); cover.VerticalAlignment = VerticalAlignment.Top;
        if (url == "")
        {
            cover.Background = new LinearGradientBrush(Color.FromRgb(77, 71, 200), Color.FromRgb(64, 183, 186), 32);
            var mark = Wordmark(full ? 31 : 25, Snow); mark.HorizontalAlignment = HorizontalAlignment.Center; mark.VerticalAlignment = VerticalAlignment.Center; cover.Child = mark;
        }
        if (full) artwork.SizeChanged += (_, e) => { if (e.WidthChanged && e.NewSize.Width > 0) { cover.Height = Math.Min(308, e.NewSize.Width / 2.22); artwork.Height = cover.Height + offset; } };
        var avatar = Avatar(p, artwork, creator, size); avatar.HorizontalAlignment = HorizontalAlignment.Left; avatar.VerticalAlignment = VerticalAlignment.Bottom;
        avatar.Margin = new Thickness(18, 0, 0, 4);
        artwork.Children.Insert(1, new Border { Background = Brush(dark ? Surface : White), Width = size + 8, Height = size + 8, CornerRadius = new CornerRadius(size), Margin = new Thickness(14, 0, 0, 0), HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Bottom });
        if (full)
        {
            var counts = Put(artwork, Row()); counts.VerticalAlignment = VerticalAlignment.Bottom; counts.HorizontalAlignment = HorizontalAlignment.Right;
            foreach (var (field, label) in new[] { ("member_count", "Mitglieder"), ("post_count", "Beiträge") })
                if (profile.S(field) != "")
                {
                    var metric = Put(counts, new StackPanel { Margin = new Thickness(6, 0, 13, 0) });
                    Put(metric, Txt(profile.S(field), 17, true)).TextAlignment = TextAlignment.Center;
                    Put(metric, Txt(label, 12, false, Muted)).TextAlignment = TextAlignment.Center;
                }
        }
        else if (creator.S("membership_tier_id") != "")
        {
            var name = creator.S("membership");
            Put(artwork, new Border { Child = Txt(name == "" ? "Mitglied" : name, 12, true), Background = Brush(White), CornerRadius = new CornerRadius(19), Margin = new Thickness(0, 0, 12, 36), Padding = new Thickness(13, 6, 13, 6), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Bottom });
        }
    }
    Button Follow(JToken creator)
    {
        bool following = creator.Flag("following");
        Button? button = null;
        void Reflect()
        {
            button!.Content = following ? "✓  Gefolgt" : "＋  Folgen";
            button.Foreground = Brush(following ? Ink : dark ? "#09132A" : White);
            button.Background = Brush(following ? "#00000000" : Blue); button.BorderBrush = Brush(following ? Line : Blue);
            AutomationProperties.SetName(button, (string)button.Content + " " + creator.Title());
        }
        button = Do("Folgen", async () =>
        {
            if (!Member()) return;
            if (following && !Confirm(creator.Title() + " nicht mehr folgen? Eine bezahlte Mitgliedschaft bleibt erhalten.")) return;
            await api.Send("/creators/" + Id(creator.S("handle")) + "/follow", following ? "DELETE" : "POST", following ? null : new { email_opt_in = false }, page.Token);
            following = !following; creator["following"] = following; Reflect();
        });
        button.Padding = new Thickness(15, 8, 15, 8); button.Margin = new Thickness(0);
        if (user.S("creator_id") == creator.S("id")) button.Visibility = Visibility.Collapsed;
        Reflect(); return button;
    }
    void CreatorCard(Page p, Panel grid, JToken c, bool compact)
    {
        var handle = c.S("handle");
        var panel = new StackPanel(); var box = Put(grid, new Border { BorderBrush = Brush(Line), BorderThickness = new Thickness(1), Background = Brush(dark ? Surface : White), Child = panel, CornerRadius = new CornerRadius(16), Margin = new Thickness(0, 0, 16, 17) });
        var header = new StackPanel();
        if (!compact) Banner(p, header, c);
        var summary = Put(header, new StackPanel { Margin = new Thickness(16, 10, 16, 0) });
        var name = LineOf(summary, c.Title(), 21, true); name.FontWeight = FontWeights.Bold; name.TextWrapping = TextWrapping.NoWrap; name.TextTrimming = TextTrimming.CharacterEllipsis;
        var description = LineOf(summary, c.S("bio"), 15, false, Muted); description.LineHeight = 21; description.MaxHeight = 64; description.TextTrimming = TextTrimming.CharacterEllipsis;
        if (!compact) description.Height = 64;
        Put(panel, Plain("Profil von " + c.Title(), () => Creator(handle), header));
        var footer = Put(panel, new DockPanel { Margin = new Thickness(16, 2, 16, 14) });
        DockIt(footer, Follow(c), Dock.Right);
        var tag = Txt("@" + handle, 14, false, Muted); tag.TextWrapping = TextWrapping.NoWrap; tag.TextTrimming = TextTrimming.CharacterEllipsis;
        var link = Plain("@" + handle, () => Creator(handle), tag); link.Margin = new Thickness(0, 0, 5, 0); Put(footer, link);
        box.Width = TileWidth(Math.Max(1, grid.ActualWidth), compact);
    }
    static double TileWidth(double width, bool compact) => Math.Max(1, Math.Floor(width / (compact ? 1 : Math.Max(1, Math.Min(3, (int)(width / 321))))) - 16);
    static WrapPanel CreatorGrid(Panel host, bool compact)
    {
        var grid = Put(host, new WrapPanel { Margin = new Thickness(0, 10, -16, 0) });
        grid.SizeChanged += (_, e) => { if (e.WidthChanged) foreach (Border card in grid.Children) card.Width = TileWidth(e.NewSize.Width, compact); };
        return grid;
    }
    TextBox SearchField(Panel host, string hint, string initial, int max = 100)
    {
        var group = Put(host, new Grid { Margin = new Thickness(0, 2, 0, 14) });
        var field = Input(group, "", initial, limit: max);
        field.Margin = new Thickness(0); field.Padding = new Thickness(40, 10, 40, 10); field.FontSize = 16; field.VerticalContentAlignment = VerticalAlignment.Center;
        var icon = Put(group, Glyph("\uE721", 17, Muted)); icon.IsHitTestVisible = false; icon.Margin = new Thickness(14, 0, 0, 0); icon.HorizontalAlignment = HorizontalAlignment.Left;
        var placeholder = Put(group, Txt(hint, 16, false, Muted)); placeholder.Margin = new Thickness(42, 0, 37, 0); placeholder.VerticalAlignment = VerticalAlignment.Center; placeholder.IsHitTestVisible = false;
        var clear = Put(group, IconButton("\uE711", "Eingabe löschen", () => { field.Clear(); field.Focus(); })); clear.HorizontalAlignment = HorizontalAlignment.Right;
        void Changed() { placeholder.Visibility = field.Text.Length == 0 ? Visibility.Visible : Visibility.Collapsed; clear.Visibility = field.Text.Length == 0 ? Visibility.Collapsed : Visibility.Visible; }
        field.TextChanged += (_, _) => Changed(); Changed(); AutomationProperties.SetName(field, hint); return field;
    }
    void Discover(string query = "", string type = "", bool compact = false, bool focus = false) => Go("Entdecken", async p =>
    {
        var top = Put(p, new DockPanel());
        DockIt(top, IconButton(compact ? "\uE80A" : "\uE8FD", compact ? "Raster" : "Liste", () => Discover(query, type, !compact)), Dock.Right);
        DockIt(top, IconButton("\uE8A1", "Vereinshefte", () => Magazines()), Dock.Right);
        Header(top, "Entdecken");
        var search = SearchField(p, "Creator suchen", query);
        var chips = Put(p, Row()); var results = Put(p, new StackPanel());
        var types = new[] { ("", "Alle"), ("streamer", "Streaming"), ("video,podcast", "Video & Podcast"), ("music", "Musik"), ("art,photography", "Kunst & Fotografie"), ("writing", "Schreiben"), ("education,coaching", "Wissen & Coaching"), ("community", "Community"), ("fitness", "Fitness") };
        string[] available = Array.Empty<string>();
        int generation = 0;
        void Choices()
        {
            chips.Children.Clear();
            foreach (var (key, name) in types)
            {
                if (key != "" && type != key && available.Length > 0 && !key.Split(',').Intersect(available).Any()) continue;
                Put(chips, Chip(name, key == type, () => { type = type == key ? "" : key; Choices(); _ = Refresh(false); }));
            }
        }
        async Task Refresh(bool wait)
        {
            var ticket = ++generation; query = search.Text.Trim();
            try
            {
                if (wait) await Task.Delay(320, p.Token);
                if (ticket != generation) return;
                var path = Param(Param("/creators?limit=24", "query", query), "types", type);
                var data = await Get(p, path);
                if (ticket != generation) return;
                if (data.Rows("types").Count > 0) { available = data.Rows("types").Select(x => x.S()).ToArray(); Choices(); }
                results.Children.Clear(); var grid = CreatorGrid(results, compact);
                if (data.Rows().Count == 0) { Section(results, "Keine Treffer"); LineOf(results, "Ändere den Suchbegriff oder wähle ein anderes Thema.", 15, false, Muted); }
                void Fill(JObject response)
                {
                    foreach (var c in response.Rows()) CreatorCard(p, grid, c, compact);
                    var cursor = response.S("next_cursor");
                    if (cursor == "") return;
                    Button? more = null; more = Do("Mehr laden", async () =>
                    {
                        var next = await Get(p, Param(path, "cursor", cursor)); if (ticket != generation) return;
                        results.Children.Remove(more); Fill(next);
                    }); Put(results, more);
                }
                Fill(data);
            }
            catch (Exception ex) when (ticket != generation || p.Token.IsCancellationRequested) { _ = ex; }
            catch (Exception ex)
            {
                if (ex is Problem problem && problem.Code is "expired" or "mfa_required") { Report(ex); return; }
                results.Children.Clear(); LineOf(results, Error(ex)); Put(results, Btn("Erneut versuchen", () => _ = Refresh(false)));
            }
        }
        search.TextChanged += (_, _) => _ = Refresh(true);
        search.KeyDown += (_, e) => { if (e.Key == Key.Return) { e.Handled = true; _ = Refresh(false); } };
        Choices(); if (focus) search.Focus(); await Refresh(false);
    }, true);
}
