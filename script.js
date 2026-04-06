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
const barraVelocidade = document.querySelector('#controle-velocidade');
const sintetizador = window.speechSynthesis;

// --- CONFIGURAÇÃO DE VOZES ---
function carregarVozes() {
    const vozesBR = sintetizador.getVoices().filter(v => v.lang.includes('pt-BR'));
    seletorVozes.innerHTML = vozesBR.map(v => `<option value="${v.name}">${v.name}</option>`).join('');
    
    const salva = localStorage.getItem('voz_preferida');
    if (salva) seletorVozes.value = salva;
}
sintetizador.onvoiceschanged = carregarVozes;

seletorVozes.onchange = () => {
    localStorage.setItem('voz_preferida', seletorVozes.value);
};

// --- RENDERIZAÇÃO DO PDF ---
function obterEscala() {
    const largura = window.innerWidth;
    if (largura < 600) return 0.8;
    if (largura < 1024) return 1.2;
    return 1.5;
}

async function renderizarPDF() {
    if (!documentoGlobal) return;
    visualizador.innerHTML = '';
    
    const escala = obterEscala();
    const inicio = modoContinuo ? 1 : paginaAtual;
    const fim = modoContinuo ? documentoGlobal.numPages : paginaAtual;

    document.querySelector('#controles-paginacao').classList.toggle('oculto', modoContinuo);
    document.querySelector('#info-pag').textContent = `${paginaAtual} / ${documentoGlobal.numPages}`;

    for (let i = inicio; i <= fim; i++) {
        const pagina = await documentoGlobal.getPage(i);
        const visualizacao = pagina.getViewport({ scale: escala });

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

// --- CONTROLES DE ÁUDIO ---
barraVelocidade.oninput = () => {
    document.querySelector('#valor-vel').textContent = barraVelocidade.value;
};

btnPlayStop.onclick = () => {
    // Se estiver lendo OU pausado, a ação deve ser PARAR
    if (sintetizador.speaking || sintetizador.paused) {
        sintetizador.cancel();
        resetarInterfacePlayer();
        window.getSelection().removeAllRanges(); // Limpa a seleção azul da tela
    } else {
        iniciarLeitura();
    }
};

btnPausar.onclick = () => {
    // Pausa
    if (sintetizador.speaking && !sintetizador.paused) {
        sintetizador.pause();
        btnPausar.textContent = "Retomar";
        statusLeitura.textContent = "Leitura pausada.";
    } 
    // Retoma
    else if (sintetizador.paused) {
        sintetizador.resume();
        btnPausar.textContent = "Pausar";
        statusLeitura.textContent = "Lendo agora...";
    }
};

async function iniciarLeitura() {
    // Se não houver texto selecionado, lê a página toda
    if (!textoParaLer && documentoGlobal) {
        const p = await documentoGlobal.getPage(paginaAtual);
        const c = await p.getTextContent();
        textoParaLer = c.items.map(item => item.str).join(' ');
    }
    executarFala();
}

function executarFala() {
    if (!textoParaLer) return;
    
    sintetizador.cancel(); // Garante que não sobreponha áudios

    setTimeout(() => {
        const fala = new SpeechSynthesisUtterance(textoParaLer);
        fala.voice = sintetizador.getVoices().find(v => v.name === seletorVozes.value);
        fala.rate = parseFloat(barraVelocidade.value);
        
        fala.onstart = configurarInterfaceLendo;
        
        fala.onend = () => { 
            resetarInterfacePlayer(); 
        };
        
        sintetizador.speak(fala);
    }, 50);
}

function configurarInterfaceLendo() {
    btnPlayStop.textContent = "Parar";
    btnPlayStop.className = "cor-perigo";
    btnPausar.disabled = false;
    btnPausar.textContent = "Pausar";
    statusLeitura.textContent = "Lendo agora...";
}

function resetarInterfacePlayer() {
    btnPlayStop.textContent = "Iniciar Leitura";
    btnPlayStop.className = "cor-sucesso";
    btnPausar.disabled = true;
    btnPausar.textContent = "Pausar";
    statusLeitura.textContent = "Aguardando próxima seleção...";
    textoParaLer = "";
}

// --- EVENTOS DO SISTEMA ---

// MouseUp atrelado APENAS ao visualizador do PDF para evitar bugs com os botões
visualizador.addEventListener('mouseup', () => {
    const selecao = window.getSelection().toString();
    if (selecao.length > 3) {
        textoParaLer = selecao;
        statusLeitura.textContent = "Seleção pronta para ler. Clique em Iniciar.";
        
        // Se a IA já estiver falando/pausada, interrompe e começa a ler o novo trecho
        if (sintetizador.speaking || sintetizador.paused) {
            executarFala();
        }
    }
});

document.querySelector('#selecionar-pdf').onchange = (e) => {
    const reader = new FileReader();
    reader.onload = async () => {
        documentoGlobal = await pdfJS.getDocument(new Uint8Array(reader.result)).promise;
        paginaAtual = 1; // Reseta para a página 1 ao abrir um novo PDF
        renderizarPDF();
    };
    reader.readAsArrayBuffer(e.target.files[0]);
};

document.querySelector('#btn-alternar-modo').onclick = (e) => {
    modoContinuo = !modoContinuo;
    e.target.textContent = modoContinuo ? "Modo: Ver Tudo" : "Modo: Página Única";
    renderizarPDF();
};

document.querySelector('#btn-prox').onclick = () => { 
    if (paginaAtual < documentoGlobal.numPages) { 
        paginaAtual++; 
        sintetizador.cancel();
        resetarInterfacePlayer();
        renderizarPDF(); 
    } 
};

document.querySelector('#btn-ant').onclick = () => { 
    if (paginaAtual > 1) { 
        paginaAtual--; 
        sintetizador.cancel();
        resetarInterfacePlayer();
        renderizarPDF(); 
    } 
};

// Re-renderiza o PDF se o usuário girar o celular ou redimensionar a janela
window.addEventListener('resize', () => { 
    if (documentoGlobal) renderizarPDF(); 
});

window.onload = carregarVozes;
