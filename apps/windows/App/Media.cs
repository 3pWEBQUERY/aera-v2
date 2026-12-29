using System;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Microsoft.Win32;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    readonly SemaphoreSlim downloads = new SemaphoreSlim(5);
    Border Photo(Page p, Panel host, string link, int height)
    {
        var holder = Put(host, new Border { CornerRadius = new CornerRadius(9), Height = height, Margin = new Thickness(0, 3, 0, 12), Background = Brush("#DCE7F7") });
        if (link == "") return holder;
        async Task Load()
        {
            try
            {
                var uri = ImageUri(link);
                await downloads.WaitAsync(p.Token);
                try
                {
                    var data = await api.Bytes(uri, p.Token);
                    var bitmap = await Task.Run(() => Decode(data, height), p.Token);
                    p.Token.ThrowIfCancellationRequested();
                    holder.Background = new ImageBrush(bitmap) { Stretch = height > 275 ? Stretch.Uniform : Stretch.UniformToFill };
                }
                finally { downloads.Release(); }
            }
            catch (OperationCanceledException) { }
            catch (Exception) { holder.ToolTip = "Bild konnte nicht geladen werden."; holder.Background = Brush("#DEE6F2"); }
        }
        _ = Load(); return holder;
    }
    static BitmapSource Decode(byte[] data, int height)
    {
        if (WebP.Matches(data))
        {
            try { return WebP.Decode(data, height); }
            catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException or EntryPointNotFoundException)
            {
                // WIC can still be available if policy blocks loading a codec from the user profile.
            }
        }
        using var bytes = new MemoryStream(data);
        var frame = BitmapFrame.Create(bytes, BitmapCreateOptions.DelayCreation, BitmapCacheOption.None);
        if ((long)frame.PixelWidth * frame.PixelHeight > 53000000) throw new InvalidDataException();
        bytes.Position = 0;
        var img = new BitmapImage(); img.BeginInit(); img.CacheOption = BitmapCacheOption.OnLoad;
        img.StreamSource = bytes; img.DecodePixelWidth = Math.Min(frame.PixelWidth, Math.Min(1920, height * 5)); img.EndInit(); img.Freeze();
        return img;
    }
    static Uri MediaUri(JToken access)
    {
        if (access.Flag("preparing")) throw new InvalidDataException("Deine Datei wird vorbereitet. Versuche es gleich nochmals.");
        var path = access.S("url"); return Secure(path.StartsWith("/", StringComparison.Ordinal) ? Origin + path : path);
    }
    void Media(Page p, Panel box, JToken item)
    {
        var id = item.S("id"); if (id == "") return;
        var label = item.FirstText("title", "file_name", "name");
        if (item.S("kind") == "image")
        {
            Photo(p, box, "/v1/images/" + Id(id) + "/display", 325);
            if (item.S("alt_text") != "") LineOf(box, item.S("alt_text"), 13, false, Muted);
            return;
        }
        var slot = Put(box, new StackPanel());
        var file = item.S("kind") == "file";
        Put(slot, Do((file ? "Herunterladen   " : "▶  Abspielen   ") + label, async () =>
        {
            var link = MediaUri(await api.Send("/media/" + Id(id) + "/link", "POST", ct: p.Token));
            if (file) { await Download(link, label, p.Token); return; }
            slot.Children.Clear(); Player(p, slot, link, item);
        }));
    }
    void Player(Page p, Panel host, Uri uri, JToken? item = null)
    {
        var media = Put(host, new MediaElement
        {
            LoadedBehavior = MediaState.Manual,
            UnloadedBehavior = MediaState.Close,
            Height = item.S("kind") == "audio" ? 1 : 315,
            Stretch = Stretch.Uniform
        });
        var seek = Put(host, new Slider { Minimum = 0, Maximum = 1, Margin = new Thickness(0, 10, 0, 8), IsMoveToPointEnabled = true });
        var info = LineOf(host, "Wird geladen …", 13, false, Muted);
        var row = Put(host, Row()); var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(500) };
        Add(row, Btn("▶  Wiedergabe", () => media.Play()), Btn("Pause", () => media.Pause()), Btn("Stumm", () => media.IsMuted = !media.IsMuted));
        bool update = false;
        seek.ValueChanged += (_, _) => { if (!update && media.NaturalDuration.HasTimeSpan) media.Position = TimeSpan.FromSeconds(seek.Value); };
        media.MediaOpened += (_, _) =>
        {
            if (media.NaturalDuration.HasTimeSpan) seek.Maximum = media.NaturalDuration.TimeSpan.TotalSeconds;
            if (item.N("progress_ms") > 0) media.Position = TimeSpan.FromMilliseconds(item.N("progress_ms"));
            timer.Start();
        };
        media.MediaFailed += (_, _) => { timer.Stop(); info.Text = "Windows konnte dieses Medienformat nicht wiedergeben."; };
        timer.Tick += (_, _) =>
        {
            update = true; seek.Value = media.Position.TotalSeconds; update = false;
            info.Text = media.Position.ToString(@"hh\:mm\:ss") + "  /  " + TimeSpan.FromSeconds(seek.Maximum).ToString(@"hh\:mm\:ss");
        };
        foreach (var chapter in item.Rows("chapters")) Put(row, Btn(chapter.Title(), () => media.Position = TimeSpan.FromMilliseconds(chapter.N("starts_at_ms"))));
        p.Token.Register(() =>
        {
            timer.Stop(); var position = (long)media.Position.TotalMilliseconds; media.Close();
            if (user != null && position > 0 && item.S("id") != "") _ = Progress(item.S("id"), position);
        });
        media.Source = uri; media.Play();
    }
    async Task Progress(string id, long at)
    {
        try { await api.Send("/library/progress/" + Id(id), "PUT", new { position_ms = at }); } catch (Exception) {/* Playback stays available when saving fails. */}
    }
    string? SaveTo(string name)
    {
        var safe = Path.GetFileName(name);
        foreach (var ch in Path.GetInvalidFileNameChars()) safe = safe.Replace(ch, '_');
        var dlg = new SaveFileDialog { FileName = string.IsNullOrWhiteSpace(safe) ? "Ovateo" : safe, OverwritePrompt = true };
        return dlg.ShowDialog(this) == true ? dlg.FileName : null;
    }
    async Task Download(Uri url, string name, CancellationToken ct)
    {
        var dest = SaveTo(name); if (dest == null) return;
        using var clean = Api.Client();
        using var response = await clean.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct);
        response.EnsureSuccessStatusCode();
        var temp = dest + "." + Guid.NewGuid().ToString("N") + ".part";
        try
        {
            using (var input = await response.Content.ReadAsStreamAsync())
            using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, true))
                await input.CopyToAsync(output, 81920, ct);
            if (File.Exists(dest)) File.Replace(temp, dest, null); else File.Move(temp, dest);
            status.Text = "Gespeichert unter " + dest;
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
    }
    async Task Document(Page p, string route, string name)
    {
        var dest = SaveTo(name); if (dest == null) return;
        var data = await api.Bytes(Endpoint(route), p.Token); p.Token.ThrowIfCancellationRequested();
        File.WriteAllBytes(dest, data); status.Text = "Gespeichert unter " + dest;
    }
    static string Mime(FileInfo file) => file.Extension.ToLowerInvariant() switch
    {
        ".jpg" or ".jpeg" => "image/jpeg",
        ".png" => "image/png",
        ".webp" => "image/webp",
        ".gif" => "image/gif",
        ".mp4" => "video/mp4",
        ".mov" => "video/quicktime",
        ".webm" => "video/webm",
        ".mp3" => "audio/mpeg",
        ".wav" => "audio/wav",
        ".m4a" => "audio/mp4",
        ".pdf" => "application/pdf",
        ".zip" => "application/zip",
        ".txt" => "text/plain",
        _ => "application/octet-stream"
    };
    async Task<JObject?> UploadPrivate(Page p, string path, string scope)
    {
        var dialog = new OpenFileDialog { Title = "Verschlüsselte Datei auswählen", CheckFileExists = true };
        if (dialog.ShowDialog(this) != true) return null;
        var file = new FileInfo(dialog.FileName);
        if (file.Length is < 1 or > Identity.FileLimit || file.Name.Length > 200) throw new InvalidDataException("Wähle eine Datei bis 50 MB mit einem Namen bis 200 Zeichen.");
        if (!Confirm(file.Name + " verschlüsseln und zu dieser Unterhaltung hochladen?")) return null;
        status.Text = "Anhang wird verschlüsselt …";
        try
        {
            using var input = file.OpenRead();
            if (input.Length is < 1 or > Identity.FileLimit) throw new InvalidDataException("Ungültige Dateigrösse.");
            var ticket = await api.Send(path + "/files", "POST", new { bytes = input.Length + 16 }, p.Token);
            var encrypted = await Task.Run(() =>
            {
                using var reader = new BinaryReader(input);
                return Identity.SealFile(scope, ticket.S("id"), file.Name, Mime(file), reader.ReadBytes((int)input.Length));
            }, p.Token);
            p.Token.ThrowIfCancellationRequested();
            using var clean = Api.Client(); clean.Timeout = TimeSpan.FromMinutes(15);
            using var content = new ByteArrayContent(encrypted.Bytes);
            content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
            using var result = await clean.PutAsync(MediaUri(ticket), content, p.Token);
            result.EnsureSuccessStatusCode(); return encrypted.Secret;
        }
        finally { if (page == p) status.Text = ""; }
    }
    async Task DownloadPrivate(Page p, string path, string scope, JToken file)
    {
        if (file.N("bytes") is < 1 or > Identity.FileLimit) throw new InvalidDataException("Ungültige Dateigrösse.");
        var name = file.S("name");
        if (Mime(new FileInfo("Attachment" + Path.GetExtension(name))) == "application/octet-stream") name += ".download";
        var target = SaveTo(name); if (target == null) return;
        var ticket = await Get(p, path + "/files/" + Id(file.S("id")));
        using var clean = Api.Client(); clean.Timeout = TimeSpan.FromMinutes(15);
        clean.MaxResponseContentBufferSize = file.N("bytes") + 16;
        using var result = await clean.GetAsync(MediaUri(ticket), p.Token);
        result.EnsureSuccessStatusCode();
        var bytes = await result.Content.ReadAsByteArrayAsync();
        var plain = await Task.Run(() => Identity.OpenFile(scope, file, bytes), p.Token);
        p.Token.ThrowIfCancellationRequested();
        var temp = target + "." + Guid.NewGuid().ToString("N") + ".part";
        try
        {
            using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, true))
                await stream.WriteAsync(plain, 0, plain.Length, p.Token);
            if (File.Exists(target)) File.Replace(temp, target, null); else File.Move(temp, target);
            status.Text = "Gespeichert unter " + target;
        }
        finally { Array.Clear(plain, 0, plain.Length); if (File.Exists(temp)) File.Delete(temp); }
    }
    async Task<string?> Upload(Page p, string purpose = "content", string? target = null, string? forumId = null, bool forceFile = false)
    {
        var dlg = new OpenFileDialog { Title = "Datei auswählen", CheckFileExists = true };
        if (dlg.ShowDialog(this) != true) return null;
        var file = new FileInfo(dlg.FileName);
        var mime = Mime(file);
        var kind = mime.Split('/')[0]; if (forceFile || purpose == "product" || kind is "application" or "text") kind = "file";
        var body = new JObject { ["kind"] = kind, ["purpose"] = purpose, ["mime_type"] = mime, ["file_name"] = file.Name, ["size_bytes"] = file.Length };
        if (forumId != null)
        {
            if (kind != "image") throw new InvalidDataException("Wähle ein Bild für den Chat aus.");
            body["forum_id"] = Id(forumId);
        }
        if (target != null) body["post_id"] = target;
        if (!Confirm(file.Name + " jetzt zu Ovateo hochladen?")) return null;
        status.Text = "Lade " + file.Name + " hoch …";
        try
        {
            var ticket = await api.Send("/media", "POST", body, p.Token);
            if (ticket.S("method") != "PUT") throw new InvalidDataException("Upload nicht verfügbar.");
            using var clean = Api.Client(); clean.Timeout = TimeSpan.FromMinutes(45);
            using var content = new StreamContent(file.OpenRead());
            content.Headers.ContentType = MediaTypeHeaderValue.Parse(ticket.Obj("headers").S("content-type"));
            content.Headers.ContentLength = file.Length;
            using var done = await clean.PutAsync(Secure(ticket.S("upload_url")), content, p.Token);
            done.EnsureSuccessStatusCode();
            var id = Id(ticket.S("media_id")); var path = "/media/" + id;
            var result = await api.Send(path + "/complete", "POST", ct: p.Token);
            for (int i = 0; i < 60 && result.S("status") != "ready"; i++)
            {
                if (result.S("status") is "blocked" or "failed") throw new InvalidDataException("Die Datei konnte nicht verarbeitet werden.");
                status.Text = "Ovateo verarbeitet die Datei …"; await Task.Delay(1500, p.Token); result = await Get(p, path);
            }
            if (result.S("status") != "ready") throw new InvalidDataException("Die Verarbeitung ist noch nicht abgeschlossen.");
            return id;
        }
        finally { if (p == page) status.Text = ""; }
    }
}
