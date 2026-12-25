using Microsoft.Web.WebView2.Core;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text.Json;

namespace YcfsWorkbench;

public partial class Form1 : Form
{
    private bool _started;
    private Process? _backend;
    private string _baseUrl = "";

    public Form1()
    {
        InitializeComponent();
        KeyPreview = true;
        Load += async (_, _) => await StartAsync();
        FormClosing += (_, _) => StopOwnedBackend();
        KeyDown += OnKeyDown;
    }

    private static string ResolveUrl()
    {
        var fromEnv = Environment.GetEnvironmentVariable("YCFS_WEB_URL");
        if (!string.IsNullOrWhiteSpace(fromEnv)) return fromEnv.Trim();

        try
        {
            var cfg = Path.Combine(AppContext.BaseDirectory, "appsettings.json");
            if (File.Exists(cfg))
            {
                using var doc = JsonDocument.Parse(File.ReadAllText(cfg));
                if (doc.RootElement.TryGetProperty("webUrl", out var v) && v.GetString() is { Length: > 0 } url)
                    return url;
            }
        }
        catch { /* fall through to default */ }

        return "http://127.0.0.1:8000/";
    }

    private static async Task<bool> IsHealthyAsync(string baseUrl)
    {
        try
        {
            using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
            using var resp = await client.GetAsync(baseUrl.TrimEnd('/') + "/api/health");
            return resp.IsSuccessStatusCode;
        }
        catch { return false; }
    }

    private static int FindFreePort(int start)
    {
        for (var port = start; port < start + 50; port++)
        {
            try
            {
                using var listener = new TcpListener(IPAddress.Loopback, port);
                listener.Start();
                listener.Stop();
                return port;
            }
            catch { /* occupied, try next */ }
        }
        return start;
    }

    private async Task<string> ResolveBackendAsync()
    {
        var configured = ResolveUrl();
        if (await IsHealthyAsync(configured)) return configured;

        Uri.TryCreate(configured, UriKind.Absolute, out var uri);
        var loopback = uri == null || uri.IsLoopback || uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase);
        var exe = Path.Combine(AppContext.BaseDirectory, "ycfs-backend.exe");
        if (!loopback || !File.Exists(exe)) return configured;

        var port = FindFreePort(8000);
        var dataDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "YcfsWorkbench", "data");
        Directory.CreateDirectory(dataDir);

        var psi = new ProcessStartInfo(exe, $"--host 127.0.0.1 --port {port} --data-dir \"{dataDir}\"")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            WorkingDirectory = AppContext.BaseDirectory,
        };
        var magpieKey = Environment.GetEnvironmentVariable("MAGPIE_GATEWAY_KEY");
        if (!string.IsNullOrEmpty(magpieKey)) psi.Environment["MAGPIE_GATEWAY_KEY"] = magpieKey;
        var magpieUrl = Environment.GetEnvironmentVariable("MAGPIE_BASE_URL");
        if (!string.IsNullOrEmpty(magpieUrl)) psi.Environment["MAGPIE_BASE_URL"] = magpieUrl;

        _backend = Process.Start(psi);
        var localUrl = $"http://127.0.0.1:{port}/";
        for (var i = 0; i < 80; i++)
        {
            if (await IsHealthyAsync(localUrl)) return localUrl;
            if (_backend?.HasExited == true) break;
            await Task.Delay(250);
        }
        return localUrl;
    }

    private void StopOwnedBackend()
    {
        try
        {
            if (_backend != null && !_backend.HasExited) _backend.Kill(entireProcessTree: true);
        }
        catch { /* ignore */ }
    }

    private async Task StartAsync()
    {
        if (_started) return;
        _started = true;
        try
        {
            var userData = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "YcfsWorkbench", "WebView2");
            Directory.CreateDirectory(userData);

            var env = await CoreWebView2Environment.CreateAsync(null, userData);
            await webView.EnsureCoreWebView2Async(env);

            webView.CoreWebView2.Settings.AreDevToolsEnabled = true;
            webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
            webView.CoreWebView2.NewWindowRequested += (_, e) =>
            {
                e.Handled = true;
                try { Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true }); } catch { }
            };
            webView.CoreWebView2.NavigationCompleted += (_, e) =>
            {
                if (!e.IsSuccess)
                {
                    var hint = $"""
                        <html><meta charset="utf-8"><body style="font:15px/1.7 system-ui;background:#0b1220;color:#e2e8f0;padding:36px">
                        <h2>灵敏度加满的工作台暂时连不上</h2>
                        <p>目标地址：<code>{WebUtility.HtmlEncode(_baseUrl)}</code></p>
                        <p>本机后端可能正在启动，或 Magpie 网关不可用。稍候按 <b>F5</b> 重试。</p>
                        <p style="color:#8fa3bf">错误：{WebUtility.HtmlEncode(e.WebErrorStatus.ToString())}</p>
                        </body></html>
                        """;
                    webView.CoreWebView2.NavigateToString(hint);
                }
            };

            webView.CoreWebView2.NavigateToString("<html><meta charset='utf-8'><body style='font:15px system-ui;background:#0b1220;color:#e2e8f0;padding:36px'><h2>正在启动本地服务…</h2><p>首次启动会创建数据库，请稍候。</p></body></html>");
            _baseUrl = await ResolveBackendAsync();
            webView.CoreWebView2.Navigate(_baseUrl);
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, "WebView2 初始化失败：\n" + ex.Message, "灵敏度加满的工作台", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private void OnKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode == Keys.F5)
        {
            if (!string.IsNullOrEmpty(_baseUrl)) webView.CoreWebView2?.Navigate(_baseUrl);
            else webView.CoreWebView2?.Reload();
            e.Handled = true;
        }
        else if (e.KeyCode == Keys.F11)
        {
            WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
            e.Handled = true;
        }
        else if (e.Control && e.Shift && e.KeyCode == Keys.I)
        {
            webView.CoreWebView2?.OpenDevToolsWindow();
            e.Handled = true;
        }
    }
}
