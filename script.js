const pdfJS = window['pdfjs-dist/build/pdf'];
pdfJS.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.4.120/pdf.worker.min.js';

let documentoGlobal = null;
let paginaAtual = 1;
let modoContinuo = false;
let textoParaLer = ""; 

const visualizador = document.querySelector('#visualizador-principal');
const seletorVozes = document.querySelector('#lista-vozes-br');
const btnPlayStop = document.querySelector('#btn-play-stop');
const btnPausar = document.querySelector('#btn-pausar');
const statusLeitura = document.querySelector('#status-leitura');
const controlesPag = document.querySelector('#controles-paginacao');
const barraVelocidade = document.querySelector('#controle-velocidade');

const sintetizador = window.speechSynthesis;

// --- GESTÃO DE VOZES ---
function carregarVozes() {
    const vozesBR = sintetizador.getVoices().filter(v => v.lang.includes('pt-BR'));
    seletorVozes.innerHTML = vozesBR.map(v => `<option value="${v.name}">${v.name}</option>`).join('');
    const salva = localStorage.getItem('voz_pref');
    if (salva) seletorVozes.value = salva;
}
sintetizador.onvoiceschanged = carregarVozes;

// --- FUNÇÃO DE RENDERIZAÇÃO ---
async function renderizarPDF() {
    visualizador.innerHTML = '';
    if (!documentoGlobal) return;

    const inicio = modoContinuo ? 1 : paginaAtual;
    const fim = modoContinuo ? documentoGlobal.numPages : paginaAtual;

    controlesPag.classList.toggle('oculto', modoContinuo);
    document.querySelector('#info-pag').textContent = `${paginaAtual} / ${documentoGlobal.numPages}`;

    for (let i = inicio; i <= fim; i++) {
        const pagina = await documentoGlobal.getPage(i);
        const visualizacao = pagina.getViewport({ scale: 1.5 });

        const wrapper = document.createElement('div');
        wrapper.className = 'pagina-wrapper';
        const canvas = document.createElement('canvas');
        const camadaTxt = document.createElement('div');
        camadaTxt.className = 'textLayer';

        canvas.height = visualizacao.height;
        canvas.width = visualizacao.width;
        camadaTxt.style.height = `${visualizacao.height}px`;
        camadaTxt.style.width = `${visualizacao.width}px`;

        wrapper.append(canvas, camadaTxt);
        visualizador.appendChild(wrapper);

        await pagina.render({ canvasContext: canvas.getContext('2d'), viewport: visualizacao }).promise;
        const textoObjeto = await pagina.getTextContent();
        pdfJS.renderTextLayer({ textContent: textoObjeto, container: camadaTxt, viewport: visualizacao, textDivs: [] });
    }
}

// --- CONTROLE DE ÁUDIO REATIVO ---

// Função que aplica mudanças IMEDIATAS (Voz ou Velocidade)
function aplicarMudancaImediata() {
    if (sintetizador.speaking) {
        // Se estiver lendo ou pausado, reiniciamos com as novas configs
        const estavaPausado = sintetizador.paused;
        sintetizador.cancel(); 
        
        // Pequeno delay para o navegador processar o cancelamento
        setTimeout(() => {
            iniciarNovaLeitura();
            if (estavaPausado) sintetizador.pause(); 
        }, 50);
    }
}

// Evento: Troca de Voz IMEDIATA
seletorVozes.onchange = () => {
    localStorage.setItem('voz_pref', seletorVozes.value);
    aplicarMudancaImediata();
};

// Evento: Troca de Velocidade IMEDIATA
barraVelocidade.oninput = () => {
    document.querySelector('#valor-vel').textContent = barraVelocidade.value;
    aplicarMudancaImediata();
};

btnPlayStop.onclick = () => {
    if (sintetizador.speaking && !sintetizador.paused) {
        sintetizador.cancel();
        resetarBotoes();
    } else if (sintetizador.paused) {
        sintetizador.resume();
        atualizarBotoesExecucao();
    } else {
        iniciarNovaLeitura();
    }
};

btnPausar.onclick = () => {
    if (sintetizador.speaking && !sintetizador.paused) {
        sintetizador.pause();
        btnPausar.textContent = "Retomar";
        statusLeitura.textContent = "Leitura pausada.";
    } else if (sintetizador.paused) {
        sintetizador.resume();
        btnPausar.textContent = "Pausar";
        statusLeitura.textContent = "Lendo...";
    }
};

async function iniciarNovaLeitura() {
    if (!textoParaLer && documentoGlobal) {
        const pag = await documentoGlobal.getPage(paginaAtual);
        const cont = await pag.getTextContent();
        textoParaLer = cont.items.map(i => i.str).join(' ');
    }

    if (!textoParaLer) return;

    const fala = new SpeechSynthesisUtterance(textoParaLer);
    const vozes = sintetizador.getVoices();
    fala.voice = vozes.find(v => v.name === seletorVozes.value);
    fala.rate = parseFloat(barraVelocidade.value);

    fala.onstart = () => atualizarBotoesExecucao();
    fala.onend = () => {
        if (!sintetizador.pending) resetarBotoes();
    };

    sintetizador.speak(fala);
}

function atualizarBotoesExecucao() {
    btnPlayStop.textContent = "Parar";
    btnPlayStop.className = "cor-perigo";
    btnPausar.disabled = false;
    btnPausar.textContent = "Pausar";
    statusLeitura.textContent = "Lendo agora...";
}

function resetarBotoes() {
    btnPlayStop.textContent = "Iniciar Leitura";
    btnPlayStop.className = "cor-sucesso";
    btnPausar.disabled = true;
    btnPausar.textContent = "Pausar";
    statusLeitura.textContent = "Aguardando...";
    textoParaLer = ""; // Limpa para permitir nova seleção ou nova página
}

// --- EVENTOS DE INTERFACE ---
document.querySelector('#selecionar-pdf').onchange = (e) => {
    const leitor = new FileReader();
    leitor.onload = async () => {
        const bytes = new Uint8Array(leitor.result);
        documentoGlobal = await pdfJS.getDocument(bytes).promise;
        renderizarPDF();
    };
    leitor.readAsArrayBuffer(e.target.files[0]);
};

document.querySelector('#btn-alternar-modo').onclick = (e) => {
    modoContinuo = !modoContinuo;
    e.target.textContent = modoContinuo ? "Modo: Ver Tudo" : "Modo: Página Única";
    renderizarPDF();
};

document.addEventListener('mouseup', () => {
    const selecao = window.getSelection().toString();
    if (selecao.length > 3) {
        textoParaLer = selecao;
        statusLeitura.textContent = "Texto selecionado pronto.";
        // Se já estiver lendo algo, troca para a nova seleção imediatamente
        if (sintetizador.speaking) aplicarMudancaImediata();
    }
});

document.querySelector('#btn-prox').onclick = () => { 
    if (paginaAtual < documentoGlobal.numPages) { 
        paginaAtual++; 
        sintetizador.cancel();
        renderizarPDF(); 
    } 
};
document.querySelector('#btn-ant').onclick = () => { 
    if (paginaAtual > 1) { 
        paginaAtual--; 
        sintetizador.cancel();
        renderizarPDF(); 
    } 
};

window.onload = carregarVozes;