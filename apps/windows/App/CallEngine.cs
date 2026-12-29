using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Ovateo;

internal sealed class CallEngine : IDisposable
{
    readonly Process child;
    readonly StreamWriter input;
    readonly SemaphoreSlim writing = new SemaphoreSlim(1, 1);
    public CallEngine()
    {
        using var source = Data.Resource("CallEngine.exe");
        using var sha = SHA256.Create();
        var hash = sha.ComputeHash(source);
        var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Ovateo", "Windows", "Calls");
        Directory.CreateDirectory(folder);
        var file = Path.Combine(folder, "Ovateo-" + BitConverter.ToString(hash).Replace("-", "") + ".exe");
        if (!File.Exists(file))
        {
            source.Position = 0;
            var temp = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None)) source.CopyTo(output);
                File.Move(temp, file);
            }
            finally { if (File.Exists(temp)) File.Delete(temp); }
        }
        using var local = File.OpenRead(file);
        if (!sha.ComputeHash(local).SequenceEqual(hash)) throw new InvalidDataException("Die Gesprächskomponente ist beschädigt.");
        child = Process.Start(new ProcessStartInfo(file, "--room")
        {
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardInput = true,
            UseShellExecute = false,
            StandardOutputEncoding = Encoding.UTF8,
            WorkingDirectory = folder
        }) ?? throw new IOException("Gespräch konnte nicht gestartet werden.");
        input = new StreamWriter(child.StandardInput.BaseStream, new UTF8Encoding(false)) { AutoFlush = true };
    }
    public async Task Send(object command, CancellationToken ct)
    {
        await writing.WaitAsync(ct);
        try { ct.ThrowIfCancellationRequested(); await input.WriteLineAsync(JsonConvert.SerializeObject(command)); }
        finally { writing.Release(); }
    }
    public async Task<JObject> Next()
    {
        // DirectShow can write a driver notice if no camera is installed.
        while (true)
        {
            var line = await child.StandardOutput.ReadLineAsync().ConfigureAwait(false);
            if (line == null) throw new InvalidDataException("Der Medienprozess wurde beendet.");
            if (line.StartsWith("{", StringComparison.Ordinal)) return Data.Parse(line);
        }
    }
    public async Task<JObject> Start(object command, CancellationToken ct)
    {
        await Send(command, ct);
        var response = Next();
        if (await Task.WhenAny(response, Task.Delay(TimeSpan.FromSeconds(18), ct)) != response)
        {
            Dispose();
            try { await response; } catch (Exception) { }
            ct.ThrowIfCancellationRequested();
            throw new InvalidDataException("Der Medienprozess antwortet nicht.");
        }
        return await response;
    }
    bool disposed;
    public void Dispose()
    {
        if (disposed) return; disposed = true;
        try { if (!child.HasExited) child.Kill(); }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { }
        finally { child.Dispose(); }
    }
}
