# Generates design/lightbar-mask.png from design/controller.png.
# Selects the saturated blue lightbar pixels beside and below the touchpad,
# keeps only sizeable connected regions (drops isolated blue reflections),
# dilates the selection by 2 px so the CSS colour layer covers the original
# blue cleanly, and writes a 2054 x 1601 alpha mask.
#
# Usage: powershell -ExecutionPolicy Bypass -File design/make-lightbar-mask.ps1

Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;

public static class LightbarMask
{
    public static void Build(string sourcePath, string maskPath)
    {
        using (var src = new Bitmap(sourcePath))
        {
            int w = src.Width, h = src.Height;
            int x0 = 660, x1 = 1440, y0 = 290, y1 = 710;
            int rw = x1 - x0, rh = y1 - y0;
            bool[] raw = new bool[rw * rh];

            for (int y = y0; y < y1; y++)
            {
                for (int x = x0; x < x1; x++)
                {
                    Color c = src.GetPixel(x, y);
                    bool blue = c.A > 20
                        && c.B > 80
                        && (c.B - c.R) > 25
                        && (c.B - c.G) > 8
                        && c.R < 120;
                    if (blue) raw[(y - y0) * rw + (x - x0)] = true;
                }
            }

            // Keep only connected blue regions with a meaningful area. The
            // lightbar strips are large; stray reflections around the sticks
            // are small specks.
            bool[] keep = new bool[raw.Length];
            bool[] seen = new bool[raw.Length];
            int[] queue = new int[raw.Length];
            int[] component = new int[raw.Length];
            for (int i = 0; i < raw.Length; i++)
            {
                if (!raw[i] || seen[i]) continue;
                int head = 0, tail = 0, count = 0;
                queue[tail++] = i;
                seen[i] = true;
                while (head < tail)
                {
                    int p = queue[head++];
                    component[count++] = p;
                    int px = p % rw, py = p / rw;
                    for (int dy = -1; dy <= 1; dy++)
                    {
                        for (int dx = -1; dx <= 1; dx++)
                        {
                            if (dx == 0 && dy == 0) continue;
                            int nx = px + dx, ny = py + dy;
                            if (nx < 0 || nx >= rw || ny < 0 || ny >= rh) continue;
                            int ni = ny * rw + nx;
                            if (raw[ni] && !seen[ni])
                            {
                                seen[ni] = true;
                                queue[tail++] = ni;
                            }
                        }
                    }
                }
                if (count >= 120)
                {
                    for (int j = 0; j < count; j++) keep[component[j]] = true;
                }
            }

            // Dilate by 2 px so the overlay hides the original blue edge pixels.
            int rad = 2;
            using (var mask = new Bitmap(w, h, PixelFormat.Format32bppArgb))
            {
                for (int y = y0; y < y1; y++)
                {
                    for (int x = x0; x < x1; x++)
                    {
                        bool on = false;
                        for (int dy = -rad; dy <= rad && !on; dy++)
                        {
                            for (int dx = -rad; dx <= rad && !on; dx++)
                            {
                                int nx = x + dx, ny = y + dy;
                                if (nx < x0 || nx >= x1 || ny < y0 || ny >= y1) continue;
                                if (keep[(ny - y0) * rw + (nx - x0)]) on = true;
                            }
                        }
                        if (on) mask.SetPixel(x, y, Color.FromArgb(255, 255, 255, 255));
                    }
                }

                mask.Save(maskPath, ImageFormat.Png);
            }
        }
    }
}
"@ -ReferencedAssemblies System.Drawing

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$source = Join-Path $root "controller.png"
$mask = Join-Path $root "lightbar-mask.png"

if (-not (Test-Path $source)) {
    throw "Missing $source"
}

[LightbarMask]::Build($source, $mask)
"Wrote $mask"
