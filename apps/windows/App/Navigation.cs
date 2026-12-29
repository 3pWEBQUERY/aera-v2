using System;
using System.Linq;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Media;
using Microsoft.Win32;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    void ApplyTheme(string mode)
    {
        dark = mode == "dark" || mode != "light" && Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) is int value && value == 0;
        var styles = Application.Current.Resources;
        styles["Quiet"] = Brush("#EEF1F6"); styles["Primary"] = Brush(Ink);
        styles["Accent"] = Brush(Blue); styles["Field"] = Brush(dark ? "#303034" : "#F1F1F4");
        Foreground = heading.Foreground = Brush(Ink); status.Foreground = Brush(Muted);
        Background = body.Background = Brush(dark ? Surface : White); tabs.Background = Brush(dark ? "#111113" : "#FBFBFC");
        tabs.BorderBrush = Brush(Line); progress.Foreground = Brush(Blue);
        back.Content = Glyph("\uE72B", 18, Blue);
    }
    static TextBlock Glyph(string symbol, double size, string color)
    {
        var icon = Txt(symbol, size, false, color);
        icon.FontFamily = new FontFamily("Segoe MDL2 Assets");
        icon.VerticalAlignment = VerticalAlignment.Center; icon.HorizontalAlignment = HorizontalAlignment.Center;
        return icon;
    }
    Button IconButton(string glyph, string label, Action action)
    {
        var button = Btn(label, action); button.Content = Glyph(glyph, 18, Blue);
        button.Width = 38; button.Height = 38; button.Padding = new Thickness(0); button.Margin = new Thickness(2, 0, 2, 0);
        button.Background = Brush("#00000000"); button.ToolTip = label; return button;
    }
    Button Plain(string label, Action action, object? child = null)
    {
        var button = Btn(label, action);
        button.Padding = button.Margin = new Thickness(0); button.MinHeight = 0;
        button.Background = Brush("#00000000"); button.Foreground = Brush(Blue);
        button.BorderThickness = new Thickness(0);
        button.HorizontalContentAlignment = HorizontalAlignment.Stretch;
        button.Content = child ?? label; return button;
    }
    Button Chip(string label, bool selected, Action action)
    {
        var chip = Btn(label, action);
        chip.Background = Brush(selected ? Ink : "#00000000");
        chip.Foreground = Brush(selected ? White : Ink); chip.BorderBrush = Brush(selected ? Ink : Line);
        chip.Padding = new Thickness(16, 8, 16, 8); chip.FontWeight = FontWeights.Medium;
        AutomationProperties.SetItemStatus(chip, selected ? "Ausgewählt" : "");
        return chip;
    }
    static StackPanel Wordmark(double size, string color)
    {
        var mark = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Left };
        var vector = new System.Windows.Shapes.Path { Data = Geometry.Parse("M6,12 L4,21 M16,4 L10,29 M22,7 L18,25 M28,13 L26,20"), Stroke = Brush(color), StrokeThickness = 4.5, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round };
        var tile = new Canvas { Width = 32, Height = 32 }; Put(tile, vector);
        var name = Txt("Ovateo", size, true, color); name.FontWeight = FontWeights.Bold;
        name.LayoutTransform = new ScaleTransform(.95, 1);
        name.Margin = new Thickness(size * .10, -size * .06, 0, 0);
        Add(mark, new Viewbox { Child = tile, Height = size, Width = size }, name); return mark;
    }
    double TabWidth() => Math.Max(65, Math.Min(154, (ActualWidth - 26) / 5));
    void Navigation()
    {
        if (body.Visibility != Visibility.Visible) return;
        var narrow = ActualWidth < 660;
        actions.Children.Clear(); tabRow.Children.Clear();
        back.Visibility = history.Count > 1 ? Visibility.Visible : Visibility.Collapsed;
        identity.Children.Clear();
        if (history.Count == 1 && heading.Text is "Übersicht" or "Entdecken" or "Bibliothek" or "Postfach" or "Mitteilungen")
        {
            var logo = Wordmark(22, Ink); logo.Margin = new Thickness(6, 0, 0, 0); Put(identity, logo);
        }
        else Put(identity, heading);
        if (authenticating || user == null && heading.Text is "Anmelden" or "Registrieren") { tabs.Visibility = Visibility.Collapsed; return; }
        if (!narrow) Put(actions, IconButton("\uE72C", "Aktualisieren · Strg + R", Reload));
        Put(actions, IconButton("\uE721", "Schnellzugriff · Strg + K", Quick));
        if (!narrow) Put(actions, IconButton("\uE821", "Sponsoring", () => Market()));
        if (user == null)
        {
            var enter = Btn("Anmelden", () => Welcome(), true); enter.Margin = new Thickness(6, 0, 4, 0); Put(actions, enter);
        }
        else
        {
            if (!narrow) Put(actions, IconButton("\uE7BF", "Creator-Studio · Strg + 0", () => Studio()));
            var avatar = IconButton("\uE77B", "Mein Konto", Account);
            if (user.Obj("avatar").S("url") != "")
            {
                var holder = new Grid(); Avatar(page, holder, user, 34); avatar.Content = holder;
            }
            else avatar.Background = Brush("#E7EEFF");
            Put(actions, avatar);
        }
        Put(actions, IconButton("\uE712", "Weitere Bereiche", More));
        tabs.Visibility = user == null ? Visibility.Collapsed : Visibility.Visible;
        if (user == null) return;
        void Tab(string icon, string label, Action open, bool selected, int badge = 0)
        {
            var content = new StackPanel();
            var top = Put(content, new Grid { Width = 54, Height = 27 });
            Put(top, Glyph(icon, 21, selected ? Blue : Muted));
            if (badge != 0) Put(top, new Border
            {
                CornerRadius = new CornerRadius(12),
                Background = Brush("#F83445"),
                VerticalAlignment = VerticalAlignment.Top,
                HorizontalAlignment = HorizontalAlignment.Right,
                MinWidth = badge < 0 ? 9 : 17,
                Height = badge < 0 ? 9 : 17,
                Child = badge < 0 ? null : Txt(badge > 99 ? "99+" : badge.ToString(), 11, true, "#FFFEFE"),
                Padding = new Thickness(4, 0, 4, 0)
            });
            var text = Put(content, Txt(label, narrow ? 10 : 12, selected, selected ? Blue : Muted)); text.TextAlignment = TextAlignment.Center;
            var button = Plain(label, open, content); button.Width = TabWidth();
            button.Height = 61; button.HorizontalContentAlignment = HorizontalAlignment.Center;
            AutomationProperties.SetItemStatus(button, selected ? "Ausgewählt" : "");
            Put(tabRow, button);
        }
        Tab("\uE80F", "Übersicht", Home, section == "Übersicht");
        Tab("\uE707", "Entdecken", () => Discover(), section == "Entdecken");
        Tab("\uE8F1", "Bibliothek", () => Library(), section is "Bibliothek" or "Leseliste");
        Tab("\uE8F2", "Postfach", () => Inbox(), section == "Postfach", unread ? -1 : 0);
        Tab("\uEA8F", "Mitteilungen", Notices, section == "Mitteilungen", noticeCount);
    }
    void More()
    {
        var menu = new ContextMenu { PlacementTarget = actions, Placement = System.Windows.Controls.Primitives.PlacementMode.Bottom, MinWidth = 235 };
        void Entry(string name, Action click)
        {
            var item = new MenuItem { Header = name, Padding = new Thickness(10, 7, 10, 7) };
            item.Click += (_, _) => { try { click(); } catch (Exception ex) { Report(ex); } };
            menu.Items.Add(item);
        }
        Entry("Entdecken", () => Discover());
        if (user != null)
        {
            Entry("Mein Konto", Account); Entry("Fan-Pass", () => Records("Fan-Pass", "/me/fan-pass")); Entry("Leseliste", () => Library(true)); Entry("Aktivitäten", Activity);
            Entry("Warenkorb", CartView); Entry("Creator-Studio", () => Studio());
            if (Areas.Any(a => a.Admin && a.Visible(user))) Entry("Administration", () => Studio(true));
        }
        Entry("Sponsoring", () => Market()); Entry("Vereinshefte", () => Magazines());
        Entry("Hilfe", Help); Entry("Aktualisieren", Reload);
        menu.IsOpen = true;
    }
}
