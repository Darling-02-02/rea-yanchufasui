using Microsoft.Web.WebView2.Core;
using System.Diagnostics;
using System.Text.Json;

namespace YcfsWorkbench;

public partial class Form1 : Form
{
    private bool _started;

    public Form1()
    {
        InitializeComponent();
        KeyPreview = true;
        Load += async (_, _) => await StartAsync();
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
                        <p>目标地址：<code>{System.Net.WebUtility.HtmlEncode(ResolveUrl())}</code></p>
                        <p>请先启动本地后端，或检查网络。启动后按 <b>F5</b> 重试。</p>
                        <p style="color:#8fa3bf">错误：{System.Net.WebUtility.HtmlEncode(e.WebErrorStatus.ToString())}</p>
                        </body></html>
                        """;
                    webView.CoreWebView2.NavigateToString(hint);
                }
            };
            webView.CoreWebView2.Navigate(ResolveUrl());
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
            webView.CoreWebView2?.Reload();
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
