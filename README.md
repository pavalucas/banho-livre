# Banho Livre 🌊

**Balneabilidade das praias do Rio de Janeiro no mapa.** Veja quais pontos das praias estão próprios ou impróprios para banho, segundo o [INEA](https://inea.rj.gov.br/ar-agua-e-solo/balneabilidade-das-praias) — em um mapa que traduz "Em frente à Rua Santa Clara" em lugares que todo mundo conhece.

➡️ **https://pavalucas.github.io/banho-livre/**

---

## Por que este site?

O boletim oficial de balneabilidade descreve cada ponto por referência de rua. Para quem conhece a praia por posto ou por ponto de referência — ou para quem está visitando o Rio — essas referências não dizem nada. O Banho Livre coloca cada ponto no mapa, na areia, com a cor da situação: 🟢 própria, 🔴 imprópria, ⚪ sem amostragem. E a linha da praia é colorida **só nos trechos amostrados** — entre um ponto e outro fica tracejado em cinza, porque o INEA não mediu lá.

Em português em `/` e em inglês em [`/en/`](https://pavalucas.github.io/banho-livre/en/).

## Dados

- **Fonte oficial:** INEA — Boletim de Balneabilidade (semanal).
- **Caminho:** um robô roda toda segunda-feira de manhã, lê a republicação em [PraiaLimpa.net](https://praialimpa.net/rio-de-janeiro/) (uma única requisição por semana, com User-Agent identificável) e grava `data/rio-de-janeiro.json`. Se a fonte mudar, o robô abre um issue pedindo atualização manual — o site nunca fica silenciosamente errado, e sempre mostra a data do boletim.
- **Coordenadas:** curadas à mão em `data/coords.json` — a parte mais preciosa do projeto.

## Como contribuir

As duas formas mais fáceis de ajudar (veja `CONTRIBUTING.md`):

1. **Marque um ponto errado** → [template "Localização errada"](https://github.com/pavalucas/banho-livre/issues/new?template=wrong-location.yml) ou corrija direto em `data/coords.json`.
2. **Melhore uma tradução** → edite `data/translations.json`.

### Rodando localmente

```bash
npm install
npm run dev        # http://localhost:4321
npm test           # suíte de testes
npm run build      # build de produção em dist/
```

Scripts úteis: `npm run update-data` (re-scrapes o boletim), `npm run check-data` (valida o join boletim↔coordenadas), `npm run build-segments` (regenera `data/beaches.geojson` a partir dos pontos curados + costa do OSM).

## Licença e créditos

MIT — veja [LICENSE](LICENSE). Dados por [INEA](https://inea.rj.gov.br/ar-agua-e-solo/balneabilidade-das-praias); republicação via [PraiaLimpa.net](https://praialimpa.net/); mapa por [MapLibre](https://maplibre.org/) + tiles CARTO/OpenStreetMap.

Se o site te ajudou a escolher a praia, considere [pagar um café ☕](https://buymeacoffee.com/pavalucas) — ajuda a manter o projeto no ar.

---

## English (short)

**Bathing-water quality of Rio de Janeiro's beaches on a map.** The official bulletin describes each sampling point by street reference; this site places them on the sand, in green (safe), red (unsafe) or gray (not sampled), with English at [/en/](https://pavalucas.github.io/banho-livre/en/). Data from INEA (weekly), piped via PraiaLimpa.net by a weekly robot; coordinates are hand-curated in `data/coords.json` — the most valuable file here. Want to help? Fix a marker location or a translation — see CONTRIBUTING.md. MIT licensed.
