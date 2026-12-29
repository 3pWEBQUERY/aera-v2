using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Interop;
using System.Windows.Threading;
using System.Runtime.InteropServices;
using System.IO;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed class Page : StackPanel
{
    private readonly CancellationTokenSource lifetime = new CancellationTokenSource();
    public CancellationToken Token => lifetime.Token;
    public void Leave() => lifetime.Cancel();
}

internal sealed partial class Shell : Window
{
    const string Ink = "#18181B", Muted = "#696970", Blue = "#294FE6", Surface = "#F5F5F7", Line = "#E4E4E8", White = "#FFFFFF";
    static bool dark;
    readonly Grid canvas = new Grid();
    readonly Grid identity = new Grid { VerticalAlignment = VerticalAlignment.Center };
    readonly DockPanel body = new DockPanel();
    readonly StackPanel actions = new StackPanel { Orientation = Orientation.Horizontal };
    readonly Border tabs = new Border { BorderThickness = new Thickness(0, 1, 0, 0) };
    readonly StackPanel tabRow = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Center };
    int noticeCount; bool unread;
    Action? closeWelcome;
    readonly Api api;
    readonly ScrollViewer scroll = new ScrollViewer { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled };
    readonly TextBlock heading = Txt("", 17, true), status = Txt("", 12, false, Muted);
    readonly ProgressBar progress = new ProgressBar { Height = 2, IsIndeterminate = true, Visibility = Visibility.Hidden, Foreground = Brush(Blue) };
    readonly Button back;
    readonly Stack<(string Title, Func<Page, Task> Load)> history = new Stack<(string, Func<Page, Task>)>();
    Page page = new Page();
    JObject? user;
    int busy;
    bool authenticating;
    string section = "";
    readonly DispatcherTimer notices = new DispatcherTimer { Interval = TimeSpan.FromSeconds(45) };

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string name);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    static readonly uint ShowMessage = RegisterWindowMessage("Ovateo.Windows.2.Activate");
    public static void Signal(bool quick) => PostMessage(new IntPtr(0xffff), ShowMessage, new IntPtr(quick ? 1 : 0), IntPtr.Zero);

    public Shell(bool quick)
    {
        api = new Api(Vault.Load("Session"), v => Vault.Save("Session", v));
        Width = Math.Min(1230, SystemParameters.WorkArea.Width - 32); Height = Math.Min(845, SystemParameters.WorkArea.Height - 28);
        MinWidth = Math.Min(392, Width); MinHeight = Math.Min(470, Height);
        Title = "Ovateo"; WindowStartupLocation = WindowStartupLocation.CenterScreen; Language = System.Windows.Markup.XmlLanguage.GetLanguage("de-CH");
        FontFamily = new FontFamily("Segoe UI"); FontSize = 14; Foreground = Brush(Ink); Background = Brush(Surface); UseLayoutRounding = true;
        Icon = Asset("Ovateo.png");
        Content = canvas; Put(canvas, body); tabs.Child = tabRow;
        DockIt(body, tabs, Dock.Bottom);
        var bar = new DockPanel { Margin = new Thickness(14, 10, 14, 6) };
        back = IconButton("\uE72B", "Zurück  ·  Alt + ←", Back);
        DockIt(bar, back, Dock.Left); DockIt(bar, actions, Dock.Right);
        heading.VerticalAlignment = VerticalAlignment.Center; heading.TextWrapping = TextWrapping.NoWrap;
        heading.TextTrimming = TextTrimming.CharacterEllipsis; heading.Margin = new Thickness(8, 0, 4, 0); identity.Children.Add(heading); bar.Children.Add(identity);
        DockIt(body, bar, Dock.Top); DockIt(body, progress, Dock.Top);
        status.Margin = new Thickness(22, 3, 22, 4); DockIt(body, status, Dock.Bottom); body.Children.Add(scroll);
        ApplyTheme("auto");
        SizeChanged += (_, e) =>
        {
            if (!e.WidthChanged || !body.IsVisible) return;
            if ((e.PreviousSize.Width < 660) != (e.NewSize.Width < 660)) Navigation();
            else foreach (Button tab in tabRow.Children) tab.Width = TabWidth();
        };
        SourceInitialized += (_, _) => HwndSource.FromHwnd(new WindowInteropHelper(this).Handle).AddHook(
            (IntPtr hwnd, int msg, IntPtr w, IntPtr l, ref bool handled) =>
            {
                if (msg == ShowMessage && IsEnabled) { WindowState = WindowState.Normal; Activate(); if (w != IntPtr.Zero && !authenticating) Quick(); handled = true; }
                return IntPtr.Zero;
            });
        PreviewKeyDown += Keys;
        Closed += (_, _) => { notices.Stop(); page.Leave(); api.Dispose(); };
        notices.Tick += async (_, _) => await CheckNotices();
        Loaded += (_, _) => Go("Ovateo", async p =>
        {
            if (api.SignedIn)
            {
                try { await Verify(p.Token); }
                catch (HttpRequestException) { Offline(p); return; }
                catch (TaskCanceledException) when (!p.Token.IsCancellationRequested) { Offline(p); return; }
            }
            if (!authenticating) { if (quick) Quick(); else if (user == null) Welcome(); else Home(); }
        }, true);
    }
    void Keys(object? sender, KeyEventArgs e)
    {
        if (!IsEnabled) return;
        if (e.Key == Key.Escape && closeWelcome != null) { closeWelcome(); e.Handled = true; return; }
        if (authenticating) return;
        if (e.Key == Key.System && e.SystemKey == Key.Left) { Back(); e.Handled = true; return; }
        if (Keyboard.Modifiers != ModifierKeys.Control) return;
        Action? action = e.Key switch
        {
            Key.D1 => Home,
            Key.D2 or Key.F => () => Discover(focus: true),
            Key.D3 => () => Library(),
            Key.D4 => () => Inbox(),
            Key.D5 => Notices,
            Key.D6 => () => Market(),
            Key.D0 => () => Studio(),
            Key.R => Reload,
            Key.L or Key.K => Quick,
            Key.OemComma => Account,
            _ => null
        };
        if (action != null) { e.Handled = true; action(); }
    }
    static SolidColorBrush Brush(string hex)
    {
        if (dark) hex = hex switch { Ink => "#F6F6FA", Muted => "#B5B5BD", Blue => "#8CAAFF", Surface => "#000000", Line => "#363638", White => "#1C1C1E", "#EEF1F6" => "#303032", "#DCE7F7" => "#252B3F", "#E7EEFF" => "#202B4A", _ => hex };
        var b = new SolidColorBrush((Color)ColorConverter.ConvertFromString(hex)); b.Freeze(); return b;
    }
    static BitmapSource Asset(string name)
    {
        using var stream = Resource(name);
        var bitmap = BitmapFrame.Create(stream, BitmapCreateOptions.None, BitmapCacheOption.OnLoad); bitmap.Freeze(); return bitmap;
    }
    static T Put<T>(Panel root, T view) where T : UIElement { root.Children.Add(view); return view; }
    static void Add(Panel root, params UIElement[] children) { foreach (var child in children) root.Children.Add(child); }
    static void DockIt(DockPanel root, UIElement view, Dock edge) { DockPanel.SetDock(view, edge); root.Children.Add(view); }
    static TextBlock Txt(string title, double size = 14, bool bold = false, string color = Ink) => new TextBlock
    {
        Text = title,
        FontSize = size,
        FontWeight = bold ? FontWeights.SemiBold : FontWeights.Normal,
        Foreground = Brush(color),
        TextWrapping = TextWrapping.Wrap
    };
    static WrapPanel Row() => new WrapPanel { VerticalAlignment = VerticalAlignment.Center };
    static TextBlock LineOf(Panel p, string title, double size = 14, bool bold = false, string color = Ink)
    {
        var b = Txt(title, size, bold, color); b.Margin = new Thickness(0, 0, 0, 8); return Put(p, b);
    }
    static void Header(Panel p, string text, string sub = "")
    {
        var h = LineOf(p, text, p is Page ? 33 : 25, true); h.FontWeight = FontWeights.Bold;
        if (sub != "") LineOf(p, sub, 14, false, Muted);
    }
    static void Section(Panel p, string text)
    {
        var b = LineOf(p, text, 18, true); b.Margin = new Thickness(0, 15, 0, 11);
    }
    static StackPanel Card(Panel p, double width = double.NaN)
    {
        var column = new StackPanel();
        Put(p, new Border
        {
            Padding = new Thickness(18, 16, 18, 12),
            Margin = new Thickness(0, 0, double.IsNaN(width) ? 0 : 12, 13),
            Background = Brush(White),
            BorderBrush = Brush(Line),
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(13),
            Width = width,
            Child = column
        });
        return column;
    }
    static TextBox Input(Panel p, string title, string value = "", int lines = 1, int limit = 50000)
    {
        if (title != "") LineOf(p, title, 13, true);
        var field = new TextBox
        {
            Text = value,
            MaxLength = limit,
            AcceptsReturn = lines > 1,
            TextWrapping = lines > 1 ? TextWrapping.Wrap : TextWrapping.NoWrap,
            MinLines = lines,
            MaxLines = Math.Max(lines, 12),
            VerticalScrollBarVisibility = lines > 1 ? ScrollBarVisibility.Auto : ScrollBarVisibility.Hidden
        };
        AutomationProperties.SetName(field, title); return Put(p, field);
    }
    static CheckBox Check(Panel p, string text, bool selected = false) => Put(p, new CheckBox { Content = Txt(text), IsChecked = selected });
    static ComboBox Pick(Panel p, string name, IEnumerable<string> options, int initial = 0)
    {
        var box = new ComboBox { ItemsSource = options.ToArray(), SelectedIndex = initial, MinWidth = 118 };
        AutomationProperties.SetName(box, name); return Put(p, box);
    }
    Button Btn(string title, Action click, bool main = false)
    {
        var b = new Button { Content = title };
        AutomationProperties.SetName(b, title);
        if (main) { b.Background = Brush(Blue); b.Foreground = Brush(dark ? "#09132A" : White); }
        b.Click += (_, _) => { try { click(); } catch (Exception error) { Report(error); } };
        return b;
    }
    Button Do(string title, Func<Task> action, bool main = false)
    {
        var b = Btn(title, () => { }, main);
        b.Click += async (_, _) =>
        {
            if (!b.IsEnabled) return;
            b.IsEnabled = false;
            var origin = page;
            try { await action(); }
            catch (Exception e) { if (origin == page) Report(e); }
            finally { b.IsEnabled = true; }
        };
        return b;
    }
    bool Confirm(string question) => MessageBox.Show(this, question, "Ovateo", MessageBoxButton.YesNo, MessageBoxImage.Question, MessageBoxResult.No) == MessageBoxResult.Yes;
    void Report(Exception e)
    {
        if (e is Problem pr && pr.Code == "expired") { Reset(); SignIn(); return; }
        if (e is Problem m && m.Code == "mfa_required") { Mfa(); return; }
        if (e is OperationCanceledException && !(e is TaskCanceledException)) return;
        MessageBox.Show(this, Error(e), "Ovateo", MessageBoxButton.OK, MessageBoxImage.Information);
    }
    static string Error(Exception e) => e is HttpRequestException || e is TaskCanceledException ? "Verbindung fehlgeschlagen. Prüfe das Internet und versuche es erneut." :
        e is InvalidDataException || e is Problem ? e.Message : "Diese Aktion konnte nicht abgeschlossen werden. Prüfe die Angaben und versuche es erneut.";
    void Back() { if (history.Count > 1) { history.Pop(); Render(); } }
    void Reload() { if (history.Count > 0) Render(); }
    void Go(string title, Func<Page, Task> load, bool root = false, bool replace = false)
    {
        if (root) history.Clear(); else if (replace && history.Count > 0) history.Pop();
        if (root || history.Count == 0) section = title;
        history.Push((title, load)); Render();
    }
    async void Render()
    {
        var entry = history.Peek(); page.Leave();
        closeWelcome = null;
        if (canvas.Children.Count > 1) canvas.Children.RemoveRange(1, canvas.Children.Count - 1);
        body.Visibility = Visibility.Visible;
        var current = page = new Page { Margin = new Thickness(20, 4, 20, 22), MaxWidth = 1080 };
        scroll.Content = current; scroll.ScrollToTop(); status.Text = ""; heading.Text = entry.Title; Title = entry.Title + "  ·  Ovateo";
        Navigation();
        progress.Visibility = Visibility.Visible;
        try { await entry.Load(current); }
        catch (Exception e) when (current.Token.IsCancellationRequested) { _ = e; }
        catch (Problem e) when (e.Code == "expired" || e.Code == "mfa_required") { Report(e); }
        catch (Exception e)
        {
            var card = Card(current); LineOf(card, Error(e), 15, true); var actions = Put(card, Row()); Put(actions, Btn("Erneut versuchen", Reload, true));
            if (api.SignedIn) Put(actions, Btn("Offline-Leseliste", () => Go("Leseliste", p => { Offline(p); return Task.CompletedTask; })));
        }
        finally { if (page == current) progress.Visibility = Visibility.Hidden; }
    }
    void Home() { if (user == null) Discover(); else Feed(); }
    bool Member() { if (user != null) return true; SignIn(); return false; }
    Task<JObject> Get(Page p, string path) => api.Send(path, ct: p.Token);
    async Task Change(string path, string method = "POST", object? value = null)
    {
        var p = page;
        if (busy != 0) return;
        try
        {
            busy++;
            await api.Send(path, method, value, p.Token);
            if (p == page) Reload();
        }
        finally { busy--; }
    }
}
