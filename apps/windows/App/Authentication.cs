using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using Microsoft.Win32;
using static Ovateo.Data;

namespace Ovateo;

internal static class AuthorizationReturn
{
    static string PipeName(string state) => "Ovateo-Login-" + state;
    // A one-use pipe is open only while its corresponding provider window is pending.
    internal static int Forward(string value)
    {
        if (!SignInFlow.IsCallback(value)) return 2;
        try
        {
            string state = value.Split('=')[1].Split('&')[0];
            using var client = new NamedPipeClientStream(".", PipeName(state), PipeDirection.Out, PipeOptions.None, TokenImpersonationLevel.Identification);
            client.Connect(2000);
            var bytes = Encoding.ASCII.GetBytes(value); client.Write(bytes, 0, bytes.Length); client.Flush();
            return 0;
        }
        catch (Exception ex) when (ex is TimeoutException or IOException or UnauthorizedAccessException) { return 1; }
    }
    internal static async Task<string> Begin(SignInFlow attempt, string provider, CancellationToken ct)
    {
        var command = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Classes\" + SignInFlow.Scheme + @"\shell\open\command", "", "") as string;
        if (string.IsNullOrEmpty(command)) throw new InvalidDataException("Für die automatische Rückkehr von Apple oder Google installiere Ovateo mit dem Windows-Setup. E-Mail und Passkey funktionieren auch in der portablen App.");
        using var identity = WindowsIdentity.GetCurrent();
        var acl = new PipeSecurity();
        acl.SetAccessRuleProtection(true, false);
        acl.AddAccessRule(new PipeAccessRule(identity.User!, PipeAccessRights.FullControl, AccessControlType.Allow));
        using var server = new NamedPipeServerStream(PipeName(attempt.State), PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 512, 512, acl);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromMinutes(5));
        var token = timeout.Token;
        try
        {
            var ready = server.WaitForConnectionAsync(token);
            using var browser = Process.Start(new ProcessStartInfo(attempt.Start(provider).AbsoluteUri) { UseShellExecute = true });
            await ready;
            var bytes = new byte[257]; int count = 0;
            while (count < bytes.Length)
            {
                int read = await server.ReadAsync(bytes, count, bytes.Length - count, token);
                if (read == 0) break; count += read;
            }
            return Encoding.ASCII.GetString(bytes, 0, count);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { throw new InvalidDataException("Die Anmeldung ist abgelaufen. Bitte erneut starten."); }
    }
}
internal sealed partial class Shell
{
    bool signingIn;
    async Task CompleteLogin(Page source, string path, object body)
    {
        source.Token.ThrowIfCancellationRequested();
        await api.Send(path, "POST", body, source.Token);
        await Verify(source.Token); if (!authenticating) Home();
    }
    async Task ExternalLogin(string provider)
    {
        if (signingIn || user != null) return;
        var name = provider == "apple" ? "Apple" : "Google";
        if (!Confirm("Für die Anmeldung bei " + name + " wird der Systembrowser geöffnet. Danach kehrst du zu Ovateo zurück. Fortfahren?")) return;
        var source = page;
        signingIn = true;
        try
        {
            var attempt = new SignInFlow();
            var target = await AuthorizationReturn.Begin(attempt, provider, source.Token);
            if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
            Activate();
            await CompleteLogin(source, "/auth/ios/exchange", attempt.Exchange(target));
        }
        finally { signingIn = false; }
    }
    async Task PasskeyLogin(Page source)
    {
        if (signingIn || user != null) return;
        signingIn = true;
        try
        {
            var handle = new WindowInteropHelper(this).Handle;
            var request = await api.Send("/auth/passkeys/challenge", "POST", ct: source.Token);
            var data = await Task.Run(() => WindowsPasskey.Run(handle, request, false), source.Token);
            await CompleteLogin(source, "/auth/passkeys/verify", data);
        }
        finally { signingIn = false; }
    }
    void Passkeys() => Go("Passkeys", async p =>
    {
        Header(p, "Passkeys", "Melde dich mit Windows Hello, einem Sicherheitsschlüssel oder einem anderen Gerät an.");
        var enroll = Card(p);
        var label = Input(enroll, "Name des Passkeys", "Windows", limit: 60);
        Put(enroll, Do("Passkey erstellen", async () =>
        {
            var title = label.Text.Trim(); if (title.Length == 0) throw new InvalidDataException("Gib dem Passkey einen Namen.");
            var handle = new WindowInteropHelper(this).Handle;
            var request = await api.Send("/me/passkeys/challenge", "POST", ct: p.Token);
            var body = await Task.Run(() => WindowsPasskey.Run(handle, request, true), p.Token);
            p.Token.ThrowIfCancellationRequested();
            body["label"] = title;
            await api.Send("/me/passkeys", "POST", body, p.Token); Reload();
        }, true));
        await Pages(p, "/me/passkeys", row =>
        {
            var box = Card(p);
            LineOf(box, row.Title(), 17, true);
            LineOf(box, "Erstellt am " + DateText(row.S("created_at")) + (row.S("last_used_at") == "" ? "" : "  ·  Zuletzt verwendet " + DateText(row.S("last_used_at"))), 13, false, Muted);
            Put(box, Do("Entfernen", async () => { if (Confirm("Passkey „" + row.Title() + "“ von diesem Konto entfernen?")) await Change("/me/passkeys/" + Id(row.S("id")), "DELETE"); }));
        }, "Du hast noch keine Passkeys.");
    });
}
