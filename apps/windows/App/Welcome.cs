using System;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Xml.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    const string Snow = "#FFFEFE";
    static Viewbox ProviderMark(string provider)
    {
        var symbol = new Canvas { Width = 24, Height = 24 };
        if (provider == "google")
        {
            using var stream = Resource("Google.svg");
            foreach (var path in XDocument.Load(stream).Root!.Elements())
                Put(symbol, new System.Windows.Shapes.Path { Data = Geometry.Parse(path.Attribute("d")!.Value), Fill = Brush(path.Attribute("fill")!.Value) });
        }
        else
        {
            var fruit = Geometry.Parse("M17.1,1 C17.3,3.5 15.3,6.2 12.6,6.1 C12.5,3.7 14.6,1.3 17.1,1 M20.5,8.1 C17,10.2 17.4,15 21.1,16.6 C20.2,19.1 18.1,22.9 16.1,22.9 C14.6,22.9 13.9,21.9 12.1,21.9 C10.4,21.9 9.3,22.9 8,22.9 C6.2,22.9 3.2,18.5 2.8,14 C2.1,9.6 4.7,6.4 8.2,6.4 C9.8,6.4 11.3,7.5 12.1,7.5 C13,7.5 15,6.3 16.6,6.3 C18.3,6.3 19.7,7.1 20.5,8.1 Z");
            Put(symbol, new System.Windows.Shapes.Path { Data = fruit, Fill = Brush("#080808") });
        }
        return new Viewbox { Width = 21, Height = 21, Child = symbol };
    }
    void Welcome()
    {
        if (user != null) { Home(); return; }
        Go("Willkommen", p =>
        {
            body.Visibility = Visibility.Collapsed;
            var full = Put(canvas, new Grid { Background = Brush("#090909"), ClipToBounds = true });
            var picture = Put(full, new Border { HorizontalAlignment = HorizontalAlignment.Right });
            var shade = Put(full, new Border { IsHitTestVisible = false });
            var go = Btn("Ohne Konto entdecken   →", () => Discover());
            go.Background = Brush("#A6000000"); go.BorderBrush = Brush("#72FFFFFF"); go.Foreground = Brush(Snow);
            go.HorizontalAlignment = HorizontalAlignment.Right; go.VerticalAlignment = VerticalAlignment.Top;
            var backdrop = Put(full, new ScrollViewer { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled });
            var frame = new Grid(); backdrop.Content = frame;
            var word = Put(frame, Wordmark(32, Snow)); word.VerticalAlignment = VerticalAlignment.Top;
            Put(frame, go);
            var stack = Put(frame, new StackPanel { MaxWidth = 420, HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Center });
            var dots = Put(stack, Row());
            var title = LineOf(stack, "", 55, true, Snow); title.FontWeight = FontWeights.Bold;
            var sub = LineOf(stack, "Folge deinen Lieblingscreators, entdecke neue Beiträge und bleib im Gespräch.", 17, false, "#DBFFFFFF");
            sub.LineHeight = 25;
            string[] art = { "mira-vale", "yuna-park", "atelier-kobalt" };
            string[] titles = { "Deine Creator.\nGanz nah.", "Neue Perspektiven.\nJeden Tag.", "Mittendrin.\nVon Anfang an." };
            var current = 0;
            void PlacePhoto()
            {
                if (picture.Background is not ImageBrush image || full.ActualWidth < 1 || full.ActualHeight < 1) return;
                var w = full.ActualWidth; var h = full.ActualHeight;
                var portrait = w < 720;
                picture.Width = portrait ? w : w * .665;
                picture.VerticalAlignment = VerticalAlignment.Top;
                picture.Height = portrait ? Math.Min(h, Math.Max(285, (h - stack.ActualHeight - 16) * 1.85)) : h;
                // Keep the eyes above the headline on narrow, short windows.
                image.Viewbox = portrait ? new Rect(0, 0, 1, current == 1 ? .98 : .88) : new Rect(0, 0, 1, 1);
                var fade = portrait ? Math.Min(1, picture.Height / h) : 1;
                if (portrait) shade.Background = new LinearGradientBrush(new GradientStopCollection{
                    new GradientStop(Color.FromArgb(135,0,0,0),0),new GradientStop(Colors.Transparent,.28*fade),
                    new GradientStop(Color.FromArgb(45,0,0,0),.48*fade),new GradientStop(Color.FromArgb(214,9,9,9),.77*fade),
                    new GradientStop(Color.FromRgb(9,9,9),fade)}, 90);
            }
            stack.SizeChanged += (_, _) => PlacePhoto();
            void Slide(int i)
            {
                current = (i + 3) % 3;
                picture.Background = new ImageBrush(Asset(art[current] + ".jpg")) { Stretch = Stretch.UniformToFill };
                PlacePhoto(); picture.BeginAnimation(OpacityProperty, new DoubleAnimation(.55, 1, TimeSpan.FromMilliseconds(270)));
                title.Text = titles[current]; dots.Children.Clear();
                for (int n = 0; n < 3; n++)
                {
                    int index = n; var dot = new Border { Width = index == current ? 27 : 8, Height = 7, Background = Brush(index == current ? Snow : "#70FFFFFF"), CornerRadius = new CornerRadius(7) };
                    var pageButton = Plain("Motiv " + (n + 1), () => Slide(index), dot); pageButton.Padding = new Thickness(0, 9, 7, 9); Put(dots, pageButton);
                }
            }
            Slide(0);
            var arrows = Put(frame, Row()); arrows.HorizontalAlignment = HorizontalAlignment.Right; arrows.VerticalAlignment = VerticalAlignment.Bottom;
            foreach (var dir in new[] { -1, 1 })
            {
                var arrow = IconButton(dir == 1 ? "\uE76C" : "\uE76B", dir == 1 ? "Nächstes Motiv" : "Vorheriges Motiv", () => Slide(current + dir));
                arrow.Content = Glyph(dir == 1 ? "\uE76C" : "\uE76B", 15, Snow); arrow.Background = Brush("#4D000000"); arrow.BorderBrush = Brush("#6AFFFFFF");
                arrow.Width = arrow.Height = 43; arrow.Margin = new Thickness(4, 0, 4, 0); Put(arrows, arrow);
            }
            full.PreviewKeyDown += (_, e) => { if (e.Key is Key.Left or Key.Right) { Slide(current + (e.Key == Key.Left ? -1 : 1)); e.Handled = true; } };
            double start = 0;
            frame.PreviewMouseLeftButtonDown += (_, e) => start = e.GetPosition(frame).X;
            frame.PreviewMouseLeftButtonUp += (_, e) => { var dx = e.GetPosition(frame).X - start; if (Math.Abs(dx) > 86) { Slide(current + (dx < 0 ? 1 : -1)); e.Handled = true; } };
            Button Login(string text, FrameworkElement icon, Func<Task> action, bool filled)
            {
                var button = Do(text, action); var line = new StackPanel { Orientation = Orientation.Horizontal };
                var caption = Txt(text, 16, true, filled ? "#0A0A0A" : Snow); caption.Margin = new Thickness(10, 0, 0, 0);
                Add(line, icon, caption); button.Content = line; button.Height = 51; button.Margin = new Thickness(0, 0, 0, 10);
                button.Background = Brush(filled ? Snow : "#23FFFFFF"); button.BorderBrush = Brush(filled ? Snow : "#65FFFFFF");
                return Put(stack, button);
            }
            Login("Mit Apple fortfahren", ProviderMark("apple"), () => ExternalLogin("apple"), true);
            Login("Mit Google fortfahren", ProviderMark("google"), () => ExternalLogin("google"), true);
            Login("Mit E-Mail anmelden", Glyph("\uE715", 18, Snow), () => { SignIn(); return Task.CompletedTask; }, false);
            var pass = Login("Mit Passkey anmelden", Glyph("\uE8D7", 17, Snow), () => PasskeyLogin(p), false);
            pass.Height = 41; pass.Background = pass.BorderBrush = Brush("#00000000");
            var foot = Put(stack, new DockPanel());
            var join = Plain("Mitglied werden", () => SignIn(true)); var paste = Plain("Link einfügen", () => SignIn(paste: true));
            foreach (var a in new[] { join, paste }) { a.Foreground = Brush(Snow); a.Padding = new Thickness(0, 9, 0, 9); a.FontSize = 15; }
            DockIt(foot, join, Dock.Left); paste.HorizontalAlignment = HorizontalAlignment.Right; Put(foot, paste);
            void Arrange()
            {
                double w = full.ActualWidth, h = full.ActualHeight;
                if (w < 1 || h < 1) return;
                bool portrait = w < 720; var edge = portrait ? Math.Min(26, w * .055) : Math.Min(80, w * .062);
                frame.MinHeight = h;
                PlacePhoto();
                if (!portrait) shade.Background = new LinearGradientBrush(new GradientStopCollection{
                        new GradientStop(Color.FromRgb(9,9,9),.34),new GradientStop(Color.FromArgb(207,9,9,9),.42),
                        new GradientStop(Color.FromArgb(20,9,9,9),.68),new GradientStop(Colors.Transparent,1)}, 0);
                word.Margin = new Thickness(edge, portrait ? 21 : 31, 0, 0);
                go.Margin = new Thickness(0, portrait ? 22 : 33, portrait ? edge : 40, 0);
                go.FontSize = w < 440 ? 12 : 14; go.Padding = new Thickness(w < 440 ? 10 : 16, 6, w < 440 ? 10 : 16, 6);
                arrows.Visibility = portrait ? Visibility.Collapsed : Visibility.Visible;
                arrows.Margin = new Thickness(0, 0, 38, 36);
                stack.VerticalAlignment = portrait ? VerticalAlignment.Bottom : VerticalAlignment.Center;
                stack.HorizontalAlignment = portrait ? HorizontalAlignment.Center : HorizontalAlignment.Left;
                stack.Width = portrait ? Math.Min(440, w - 2 * edge) : Math.Min(420, w * .40);
                stack.Margin = new Thickness(portrait ? 0 : edge, portrait ? Math.Max(124, h * .26) : 82, 0, portrait ? 16 : 32);
                var size = Math.Max(27, Math.Min(56, Math.Min(stack.Width / 9.25, h * (portrait && h < 760 ? .055 : .073))));
                sub.FontSize = portrait && h < 760 ? 15 : 17;
                sub.LineHeight = portrait && h < 760 ? 21 : 25;
                title.FontSize = size; title.LineHeight = size * 1.07; title.LineStackingStrategy = LineStackingStrategy.BlockLineHeight;
                dots.Margin = new Thickness(0, 0, 0, h > 700 ? 13 : 3);
                sub.Margin = new Thickness(0, 7, 0, h > 700 ? 26 : 14);
            }
            full.SizeChanged += (_, _) => Arrange(); Arrange();
            closeWelcome = () => Discover();
            return Task.CompletedTask;
        }, true);
    }
}
