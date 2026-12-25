# KickTV — Player Leve para Smart TV

Player web extremamente leve e responsivo para assistir transmissões da Kick direto pelo navegador de **qualquer Smart TV** (Samsung Tizen, LG webOS, Android TV / Google TV, Fire TV) e celular — sem precisar instalar aplicativos.

**Acesse ao vivo:** https://kicktv.cloud.run  
**Link direto para um canal:** `https://kicktv.cloud.run/<nome-do-streamer>`

---

## Principais recursos

- **Ultra leve e compatível com TVs antigas:** HTML, CSS e JavaScript ES5 puros (testado para navegadores baseados em Chromium antigo, como Samsung Tizen 2019–2021).
- **Tela inicial prática para assistir do sofá:** barra de busca centralizada com sugestões ao vivo, lista de canais ordenados por viewers com filtro por país/idioma e atalhos de canais assistidos recentemente (salvos localmente no navegador, sem login).
- **Player limpo em tela cheia:**
  - Sem chat tampando o vídeo e sem barra de volume (controlado pelo próprio controle da TV).
  - Controles agrupados e centralizados para facilitar o uso com o ponteiro do controle remoto (Pausar/Tocar, AO VIVO, Qualidade, Tela cheia, Trocar canal).
  - Ocultação automática dos controles e do cursor após 3,5 segundos.
  - **Modo Leve (HLS direto)** com baixo delay equilibrado (~4s) e **Modo Oficial** (`player.kick.com`) como alternativa a 1 clique.

---

## Como rodar localmente no PC

Requisitos: [Node.js 22+](https://nodejs.org/) (ou Bun).

```bash
git clone https://github.com/fabioaugustoo/kick-tv-player-lite.git
cd kick-tv-player-lite
npm install
npm start
```

Depois, abra no navegador: `http://localhost:8080`

---

## Aviso

Projeto independente da comunidade criado para ampliar o acesso de espectadores e streamers em Smart TVs e outros dispositivos, sem vínculo oficial ou afiliação com a Kick.com.
