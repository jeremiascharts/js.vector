// Original deterministic logo studies. This function runs inside Playwright.
export const logoCases = [
  "sello",
  "negativo",
  "monograma",
  "arcoiris",
  "pasteles",
  "facetas",
  "lineal",
  "radial",
  "fondo",
  "doble",
  "escudo",
  "jpeg",
  "mini",
  "trama",
  "filigrana",
  "orbita",
  "metal",
  "mixto",
  "cinta",
  "suave",
  "corona",
  "tipografia",
  "rgb",
  "cristal",
] as const;
export type LogoCase = (typeof logoCases)[number];
export function makeLogo(input: LogoCase | { name: LogoCase; width: number }) {
  const { name, width } =
    typeof input === "string" ? { name: input, width: 320 } : input;
  const c = document.createElement("canvas");
  c.width = name === "mini" ? 96 : width;
  c.height = (c.width * 3) / 4;
  const g = c.getContext("2d")!;
  g.scale(c.width / 320, c.width / 320);
  const navy = "#112542",
    gold = "#ffb529",
    red = "#f44654",
    teal = "#00ad99",
    white = "#ffffff";
  type Paint = string | CanvasGradient;
  function bg(p: Paint) {
    g.fillStyle = p;
    g.fillRect(0, 0, 320, 240);
  }
  function circle(x: number, y: number, r: number, p: Paint) {
    g.fillStyle = p;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  function poly(points: number[][], p: Paint) {
    g.fillStyle = p;
    g.beginPath();
    for (const [x, y] of points) g.lineTo(x, y);
    g.closePath();
    g.fill();
  }
  function star(x: number, y: number, r: number, p: Paint, k = 5) {
    poly(
      Array.from({ length: 2 * k }, (_, i) => [
        x + Math.sin((i * Math.PI) / k) * r * (i % 2 ? 0.44 : 1),
        y - Math.cos((i * Math.PI) / k) * r * (i % 2 ? 0.44 : 1),
      ]),
      p,
    );
  }
  function grad(p: CanvasGradient, colors: string[]) {
    colors.forEach((s, i) => p.addColorStop(i / (colors.length - 1), s));
    return p;
  }
  function glyph(p: Paint) {
    g.fillStyle = p;
    g.fill(
      new Path2D(
        "M36 194 L119 43 Q147 2 177 43 L208 98 L251 25 L292 25 L201 197 Q173 234 147 191 L113 133 L78 194 Z M139 101 L172 160 L189 131 L155 71 Z",
      ),
      "evenodd",
    );
  }
  function badge() {
    bg(white);
    circle(160, 120, 113, navy);
    circle(160, 120, 104, gold);
    circle(160, 120, 96, navy);
    circle(160, 120, 79, teal);
    circle(189, 95, 36, gold);
    poly(
      [
        [80, 153],
        [137, 60],
        [190, 134],
        [220, 97],
        [249, 158],
        [169, 187],
      ],
      white,
    );
    poly(
      [
        [80, 153],
        [137, 60],
        [124, 111],
        [169, 187],
      ],
      "#a1dee7",
    );
    poly(
      [
        [32, 154],
        [288, 154],
        [264, 180],
        [286, 208],
        [34, 208],
        [56, 180],
      ],
      navy,
    );
    poly(
      [
        [56, 160],
        [264, 160],
        [249, 181],
        [263, 201],
        [57, 201],
        [70, 181],
      ],
      red,
    );
    g.fillStyle = white;
    g.font = "bold 34px sans-serif";
    g.textAlign = "center";
    g.fillText("ALBA", 160, 193);
    for (const x of [85, 235]) star(x, 181, 10, white);
  }
  switch (name) {
    case "sello":
      bg(white);
      circle(160, 120, 104, navy);
      circle(160, 120, 94, white);
      circle(160, 120, 86, navy);
      star(160, 120, 78, white, 7);
      break;
    case "negativo":
      bg("#08090a");
      glyph(white);
      break;
    case "monograma":
      bg(white);
      glyph("#171717");
      break;
    case "arcoiris":
    case "pasteles": {
      const n = name === "pasteles" ? 9 : 18;
      for (let i = 0; i < n; i++) {
        g.save();
        g.translate(160, 120);
        g.rotate((i * 2 * Math.PI) / n);
        const p =
          name === "pasteles"
            ? "rgb(" +
              (244 - 4 * i) +
              "," +
              (196 + 4 * i) +
              "," +
              (181 + 6 * i) +
              ")"
            : "hsl(" + i * 20 + ",83%,54%)";
        poly(
          [
            [-4, -36],
            [4, -36],
            [100 / n, -106],
            [-100 / n, -106],
          ],
          p,
        );
        g.restore();
      }
      circle(160, 120, 25, navy);
      break;
    }
    case "facetas": {
      for (let i = 0; i < 20; i++) {
        const a = (i * Math.PI) / 10,
          b = a + Math.PI / 10;
        poly(
          [
            [160, 118],
            [160 + 131 * Math.cos(a), 118 + 104 * Math.sin(a)],
            [160 + 131 * Math.cos(b), 118 + 104 * Math.sin(b)],
          ],
          "hsl(" + (185 + i * 7) + ",75%," + (i % 2 ? 52 : 34) + "%)",
        );
      }
      star(160, 118, 66, white);
      break;
    }
    case "lineal":
      glyph(
        grad(g.createLinearGradient(57, 151, 247, 39), [
          "#7412eb",
          "#ee1080",
          "#ff9925",
        ]),
      );
      break;
    case "radial":
      circle(
        160,
        120,
        105,
        grad(g.createRadialGradient(122, 72, 0, 122, 72, 180), [
          "#fff984",
          "#ff6324",
          "#a81abc",
          "#11154a",
        ]),
      );
      break;
    case "fondo":
      bg(white);
      glyph(
        grad(g.createLinearGradient(40, 30, 280, 200), [
          "#1ed7bd",
          "#1368e1",
          "#5b19a3",
        ]),
      );
      break;
    case "doble":
      circle(
        102,
        120,
        55,
        grad(g.createLinearGradient(47, 120, 157, 120), [red, gold]),
      );
      circle(
        218,
        120,
        55,
        grad(g.createLinearGradient(218, 65, 218, 175), ["#2831c7", teal]),
      );
      break;
    case "escudo":
    case "jpeg":
    case "mini":
      badge();
      break;
    case "trama": {
      const con = g.createConicGradient(0, 160, 120);
      circle(
        160,
        120,
        109,
        grad(con, [red, gold, teal, "#2459e4", "#bb2ed4", red]),
      );
      g.globalCompositeOperation = "destination-out";
      star(160, 120, 84, white, 8);
      break;
    }
    case "filigrana":
      g.lineWidth = 2.5;
      for (let i = 0; i < 12; i++) {
        g.strokeStyle = i % 2 ? navy : teal;
        g.beginPath();
        g.ellipse(160, 108, 91, 26, (i * Math.PI) / 12, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = navy;
      g.font = "22px serif";
      g.textAlign = "center";
      g.fillText("A U R O R A", 160, 230);
      break;
    case "metal":
      glyph(
        grad(g.createLinearGradient(0, 20, 0, 212), [
          "#473220",
          "#dba743",
          "#fff7ca",
          "#a56a1d",
          "#ffdf7c",
          "#63410e",
        ]),
      );
      break;
    case "mixto": {
      const p = grad(g.createLinearGradient(70, 40, 250, 200), [
        "#0deed4",
        "#3a43fe",
        "#902ac5",
      ]);
      circle(160, 120, 108, p);
      circle(160, 120, 84, navy);
      star(160, 120, 75, gold, 6);
      circle(160, 120, 23, white);
      break;
    }
    case "cinta": {
      bg("#131f37");
      for (let i = 0; i < 5; i++) {
        const x = 26 + i * 54;
        const p = grad(g.createLinearGradient(x, 50, x, 190), [
          "#ffe148",
          "hsl(" + i * 55 + ",82%,49%)",
        ]);
        g.fillStyle = p;
        g.beginPath();
        g.roundRect(
          x,
          50 + Math.abs(i - 2) * 20,
          44,
          140 - Math.abs(i - 2) * 40,
          20,
        );
        g.fill();
      }
      break;
    }
    case "suave":
      glyph(
        grad(g.createLinearGradient(36, 20, 290, 20), ["#eed5fa", "#b4ebed"]),
      );
      break;
    case "corona":
      bg(navy);
      circle(160, 120, 95, gold);
      circle(160, 120, 91, navy);
      star(160, 120, 69, white, 12);
      for (let i = 0; i < 28; i++) {
        const a = (i * Math.PI) / 14;
        circle(
          160 + 109 * Math.cos(a),
          120 + 109 * Math.sin(a),
          5,
          "hsl(" + (i * 360) / 28 + ",77%,62%)",
        );
      }
      break;
    case "tipografia": {
      const p = grad(g.createLinearGradient(40, 100, 280, 140), [
        "#ff4021",
        "#ea227f",
        "#451bcb",
      ]);
      g.font = "bold 99px sans-serif";
      g.textAlign = "center";
      g.fillStyle = p;
      g.fillText("NOVA", 160, 153);
      g.fillStyle = navy;
      g.font = "15px sans-serif";
      g.fillText("E S T U D I O", 160, 190);
      break;
    }
    case "rgb":
      for (let i = 0; i < 3; i++) {
        const a = (i * 2 * Math.PI) / 3;
        circle(
          160 + 52 * Math.sin(a),
          120 - 52 * Math.cos(a),
          56,
          [red, teal, gold][i],
        );
      }
      star(160, 120, 40, white);
      break;
    case "cristal": {
      const p = grad(g.createRadialGradient(137, 85, 0, 137, 85, 150), [
        "#f2fff0",
        "#00dec2",
        "#4130de",
        "#171966",
      ]);
      poly(
        [
          [160, 8],
          [270, 72],
          [270, 181],
          [160, 232],
          [50, 181],
          [50, 72],
        ],
        p,
      );
      g.globalCompositeOperation = "destination-out";
      star(160, 120, 69, white, 6);
      break;
    }
    case "orbita":
      circle(148, 125, 84, "#3a19ac");
      circle(177, 99, 64, "#fd6c63");
      star(197, 99, 46, gold);
      g.lineWidth = 7;
      g.strokeStyle = "#38e3de";
      g.beginPath();
      g.ellipse(160, 120, 136, 28, -0.42, 0, Math.PI * 2);
      g.stroke();
      break;
  }
  return c.toDataURL(name === "jpeg" ? "image/jpeg" : "image/png", 0.73);
}
