using System;
using System.IO;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    // Socket events contain identifiers only. Reload with current permissions
    // into the message list, leaving the draft and its attachments in place.
    async Task Watch(Page p, string creator, Func<JObject, bool> matches, Func<Task> update)
    {
        if (user == null) return;
        var owner = user.S("id");
        var retry = 1;
        while (!p.Token.IsCancellationRequested && user.S("id") == owner)
        {
            try
            {
                using var socket = await api.Connect(Param("/realtime", "creator", creator), p.Token);
                await update();
                for (; ; )
                {
                    var evt = await Api.Receive(socket, p.Token);
                    retry = 1;
                    if (!matches(evt)) continue;
                    await Task.Delay(180, p.Token);
                    await update();
                }
            }
            catch (Exception) when (p.Token.IsCancellationRequested) { return; }
            catch (Problem e) when (e.Code is "expired" or "mfa_required") { Report(e); return; }
            catch (InvalidDataException e) { status.Text = e.Message; return; }
            catch (Exception)
            {
                try { await Task.Delay(TimeSpan.FromSeconds(retry), p.Token); }
                catch (OperationCanceledException) { return; }
                retry = Math.Min(45, retry * 2);
            }
        }
    }
}
