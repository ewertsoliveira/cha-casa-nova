// Lista de presentes: lê a planilha (via Apps Script), reserva e desiste.
(function () {
  'use strict';

  var ENDPOINT = (window.LISTA_CONFIG && window.LISTA_CONFIG.ENDPOINT || '').trim();
  var CHAVE_MEUS = 'cha-casa-nova:meus';
  var DATA_CHA = '20 de dezembro';

  var elLista = document.getElementById('lista');
  var elFiltros = document.querySelector('.filtros');
  var janela = document.getElementById('janela');
  var janelaConteudo = document.getElementById('janela-conteudo');

  var itens = [];
  var filtro = 'Todos';

  /* ---------- conversa com a planilha ---------- */

  var api = ENDPOINT ? apiReal() : apiPrevia();

  function apiReal() {
    function pedir(opcoes, url) {
      var ctrl = window.AbortController ? new AbortController() : null;
      var t = ctrl ? setTimeout(function () { ctrl.abort(); }, 20000) : null;
      if (ctrl) opcoes.signal = ctrl.signal;
      return fetch(url || ENDPOINT, opcoes).then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json();
      }).finally(function () { if (t) clearTimeout(t); });
    }
    return {
      listar: function () {
        return pedir({ cache: 'no-store' }, ENDPOINT + (ENDPOINT.indexOf('?') < 0 ? '?' : '&') + 'acao=listar');
      },
      // Corpo em texto puro: requisição simples, sem pré-checagem de CORS.
      enviar: function (dados) { return pedir({ method: 'POST', body: JSON.stringify(dados) }); }
    };
  }

  function apiPrevia() {
    document.getElementById('aviso-previa').hidden = false;
    var reservas = [];
    function lista() {
      return (window.LISTA_EXEMPLO || []).map(function (i) {
        var usadas = reservas.filter(function (r) { return r.id === i.id; }).length;
        return Object.assign({}, i, { restantes: i.quantidade - usadas });
      });
    }
    return {
      listar: function () { return Promise.resolve({ ok: true, itens: lista() }); },
      enviar: function (d) {
        var item = lista().filter(function (i) { return i.id === d.id; })[0];
        if (d.acao === 'reservar') {
          if (!item || item.restantes <= 0) return Promise.resolve({ ok: false, erro: 'esgotado' });
          reservas.push({ id: d.id, codigo: d.codigo });
          return Promise.resolve({ ok: true });
        }
        for (var k = reservas.length - 1; k >= 0; k--) {
          if (reservas[k].id === d.id && reservas[k].codigo === d.codigo) { reservas.splice(k, 1); return Promise.resolve({ ok: true }); }
        }
        return Promise.resolve({ ok: false, erro: 'codigo' });
      }
    };
  }

  /* ---------- presentes reservados neste aparelho ---------- */

  function meus() {
    try { return JSON.parse(localStorage.getItem(CHAVE_MEUS)) || []; } catch (e) { return []; }
  }
  function guardarMeu(id, mudar) {
    var m = meus().filter(function (x) { return x !== id; });
    if (mudar) m.push(id);
    try { localStorage.setItem(CHAVE_MEUS, JSON.stringify(m)); } catch (e) { /* sem armazenamento: segue sem */ }
  }

  /* ---------- carregar e desenhar ---------- */

  function carregar() {
    return api.listar().then(function (res) {
      if (!res || !res.ok || !Array.isArray(res.itens)) throw new Error('resposta');
      itens = res.itens;
      desenhar();
    }).catch(function () {
      elFiltros.hidden = true;
      elLista.innerHTML = '';
      var caixa = el('div', 'falha');
      caixa.appendChild(el('p', null, 'Não deu para carregar a lista. Confira a internet e tente de novo.'));
      var b = el('button', 'botao botao-principal', 'Tentar de novo');
      b.type = 'button';
      b.addEventListener('click', function () {
        elLista.innerHTML = '<p class="carregando">Carregando os presentes…</p>';
        carregar();
      });
      caixa.appendChild(b);
      elLista.appendChild(caixa);
    });
  }

  function comodos() {
    var vistos = [];
    itens.forEach(function (i) { if (vistos.indexOf(i.comodo) < 0) vistos.push(i.comodo); });
    return vistos;
  }

  function desenhar() {
    var lista = comodos();
    if (lista.indexOf(filtro) < 0) filtro = 'Todos';
    desenharFiltros(lista);
    elLista.innerHTML = '';
    if (!itens.length) {
      elLista.appendChild(el('p', 'carregando', 'A lista ainda está sendo montada. Volte daqui a pouco.'));
      return;
    }
    var meusIds = meus();
    lista.forEach(function (nomeComodo) {
      var sec = el('section', 'comodo');
      sec.dataset.comodo = nomeComodo;
      sec.hidden = filtro !== 'Todos' && filtro !== nomeComodo;
      sec.appendChild(el('h2', null, nomeComodo));
      var ul = el('ul', 'presentes');
      itens.filter(function (i) { return i.comodo === nomeComodo; }).forEach(function (i) {
        ul.appendChild(cartao(i, meusIds.indexOf(i.id) >= 0));
      });
      sec.appendChild(ul);
      elLista.appendChild(sec);
    });
  }

  function desenharFiltros(lista) {
    elFiltros.innerHTML = '';
    if (lista.length < 2) { elFiltros.hidden = true; return; }
    elFiltros.hidden = false;
    ['Todos'].concat(lista).forEach(function (nome) {
      var b = el('button', 'filtro', nome);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(nome === filtro));
      b.addEventListener('click', function () {
        filtro = nome;
        Array.prototype.forEach.call(elFiltros.children, function (x) { x.setAttribute('aria-pressed', String(x.textContent === nome)); });
        Array.prototype.forEach.call(elLista.querySelectorAll('.comodo'), function (s) {
          s.hidden = nome !== 'Todos' && s.dataset.comodo !== nome;
        });
      });
      elFiltros.appendChild(b);
    });
  }

  function cartao(i, meu) {
    var esgotado = i.restantes <= 0;
    var reservadoPorMim = meu && i.restantes < i.quantidade;
    var li = el('li', 'presente' + (esgotado ? ' esgotado' : ''));

    var moldura = el('div', 'foto');
    if (i.foto) {
      var img = document.createElement('img');
      img.src = i.foto; img.alt = i.nome; img.loading = 'lazy';
      img.addEventListener('error', function () { moldura.innerHTML = ''; moldura.appendChild(fotoVazia(i)); });
      moldura.appendChild(img);
    } else {
      moldura.appendChild(fotoVazia(i));
    }
    if (esgotado) moldura.appendChild(el('span', 'selo', 'Reservado'));
    li.appendChild(moldura);

    var corpo = el('div', 'corpo');
    corpo.appendChild(el('h3', null, i.nome));
    if (i.descricao) corpo.appendChild(el('p', 'descricao', i.descricao));
    if (i.valor > 0) corpo.appendChild(el('p', 'valor', 'cerca de ' + reais(i.valor)));
    if (i.quantidade > 1 && !esgotado) {
      corpo.appendChild(el('p', 'restam', i.restantes === 1 ? 'falta 1 de ' + i.quantidade : 'faltam ' + i.restantes + ' de ' + i.quantidade));
    }
    if (reservadoPorMim) corpo.appendChild(el('p', 'meu', 'Você vai dar este. Obrigado!'));

    var acoes = el('div', 'acoes');
    if (!esgotado) {
      var dar = el('button', 'botao botao-principal', 'Quero dar este');
      dar.type = 'button';
      dar.addEventListener('click', function () { abrirReserva(i); });
      acoes.appendChild(dar);
    }
    if (i.link) {
      var a = el('a', 'botao botao-link', 'Ver na loja');
      a.href = i.link; a.target = '_blank'; a.rel = 'noopener';
      acoes.appendChild(a);
    }
    if (i.restantes < i.quantidade) {
      var des = el('button', 'desistir', 'Reservei e quero desistir');
      des.type = 'button';
      des.addEventListener('click', function () { abrirDesistir(i); });
      acoes.appendChild(des);
    }
    corpo.appendChild(acoes);
    li.appendChild(corpo);
    return li;
  }

  function fotoVazia(i) {
    var d = el('div', 'foto-vazia');
    d.setAttribute('aria-hidden', 'true');
    d.textContent = (i.nome || '?').trim().charAt(0).toUpperCase();
    return d;
  }

  /* ---------- janelas ---------- */

  function abrirJanela(montar) {
    janelaConteudo.innerHTML = '';
    montar(janelaConteudo);
    if (typeof janela.showModal === 'function') { if (!janela.open) janela.showModal(); }
    else janela.setAttribute('open', '');
    var foco = janelaConteudo.querySelector('input, button');
    if (foco) foco.focus();
  }

  function fecharJanela() {
    if (typeof janela.close === 'function' && janela.open) janela.close(); else janela.removeAttribute('open');
  }

  janela.addEventListener('click', function (ev) { if (ev.target === janela) fecharJanela(); });

  function mensagem(titulo, texto, recarregar) {
    abrirJanela(function (c) {
      c.appendChild(el('h2', null, titulo)).id = 'janela-titulo';
      c.appendChild(el('p', null, texto));
      var b = el('button', 'botao botao-principal', 'Fechar');
      b.type = 'button';
      b.addEventListener('click', fecharJanela);
      c.appendChild(b);
    });
    if (recarregar) carregar();
  }

  function campo(id, rotulo, ajuda, atributos) {
    var w = el('div', 'campo');
    var l = el('label', null, rotulo); l.htmlFor = id;
    var inp = document.createElement('input'); inp.id = id;
    Object.keys(atributos || {}).forEach(function (k) { inp.setAttribute(k, atributos[k]); });
    w.appendChild(l); w.appendChild(inp);
    if (ajuda) w.appendChild(el('p', 'ajuda', ajuda));
    return w;
  }

  function rodapeForm(textoBotao) {
    var r = el('div', 'acoes-janela');
    var ok = el('button', 'botao botao-principal', textoBotao); ok.type = 'submit';
    var cancelar = el('button', 'botao botao-link', 'Cancelar'); cancelar.type = 'button';
    cancelar.addEventListener('click', fecharJanela);
    r.appendChild(ok); r.appendChild(cancelar);
    return r;
  }

  function abrirReserva(i) {
    abrirJanela(function (c) {
      c.appendChild(el('h2', null, 'Você vai dar: ' + i.nome)).id = 'janela-titulo';
      var f = el('form'); f.id = 'form-reserva'; f.noValidate = true;
      f.appendChild(campo('campo-nome', 'Seu nome', null, { autocomplete: 'name', maxlength: '60' }));
      f.appendChild(campo('campo-codigo', 'Crie um código de 4 números', 'Pode ser o final do seu celular. Guarde: ele serve para desistir depois, se precisar.', { inputmode: 'numeric', maxlength: '4', autocomplete: 'off' }));
      var erro = el('p', 'erro'); erro.id = 'erro-reserva'; erro.hidden = true; erro.setAttribute('role', 'alert');
      f.appendChild(erro);
      f.appendChild(rodapeForm('Reservar presente'));
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var nome = f.querySelector('#campo-nome').value.trim();
        var codigo = f.querySelector('#campo-codigo').value.trim();
        if (!nome) return mostrarErro(erro, 'Escreva seu nome para reservar.');
        if (!/^\d{4}$/.test(codigo)) return mostrarErro(erro, 'O código precisa ter 4 números.');
        travar(f, true);
        api.enviar({ acao: 'reservar', id: i.id, nome: nome, codigo: codigo }).then(function (res) {
          if (res && res.ok) {
            guardarMeu(i.id, true);
            mensagem('Reservado com sucesso!', 'Obrigado, ' + nome.split(/\s+/)[0] + '. Agora é só comprar pela internet e levar no dia ' + DATA_CHA + '. Se o anúncio deixar escolher a cor, prefira verde ou marrom; se for eletroportátil, 220 V. Seu código é ' + codigo + '.', true);
          } else if (res && res.erro === 'esgotado') {
            mensagem('Esse presente acabou de ser reservado', 'Outra pessoa chegou um pouquinho antes. Escolha outro presente da lista.', true);
          } else {
            travar(f, false);
            mostrarErro(erro, 'Não deu para reservar. Confira os dados e tente de novo.');
          }
        }).catch(function () {
          travar(f, false);
          mostrarErro(erro, 'Não deu para enviar. Confira a internet e tente de novo.');
        });
      });
      c.appendChild(f);
    });
  }

  function abrirDesistir(i) {
    abrirJanela(function (c) {
      c.appendChild(el('h2', null, 'Desistir de: ' + i.nome)).id = 'janela-titulo';
      var f = el('form'); f.id = 'form-desistir'; f.noValidate = true;
      f.appendChild(campo('campo-codigo-desistir', 'Seu código de 4 números', 'O mesmo que você criou ao reservar.', { inputmode: 'numeric', maxlength: '4', autocomplete: 'off' }));
      var erro = el('p', 'erro'); erro.id = 'erro-desistir'; erro.hidden = true; erro.setAttribute('role', 'alert');
      f.appendChild(erro);
      f.appendChild(rodapeForm('Desistir do presente'));
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var codigo = f.querySelector('#campo-codigo-desistir').value.trim();
        if (!/^\d{4}$/.test(codigo)) return mostrarErro(erro, 'O código precisa ter 4 números.');
        travar(f, true);
        api.enviar({ acao: 'desistir', id: i.id, codigo: codigo }).then(function (res) {
          if (res && res.ok) {
            guardarMeu(i.id, false);
            mensagem('Pronto, o presente voltou para a lista', 'Se quiser, escolha outro presente.', true);
          } else {
            travar(f, false);
            mostrarErro(erro, 'Esse código não confere. Use os 4 números que você criou ao reservar.');
          }
        }).catch(function () {
          travar(f, false);
          mostrarErro(erro, 'Não deu para enviar. Confira a internet e tente de novo.');
        });
      });
      c.appendChild(f);
    });
  }

  /* ---------- utilidades ---------- */

  function mostrarErro(elErro, texto) { elErro.textContent = texto; elErro.hidden = false; }

  function travar(form, sim) {
    Array.prototype.forEach.call(form.querySelectorAll('button, input'), function (x) { x.disabled = sim; });
    var ok = form.querySelector('button[type=submit]');
    if (ok) {
      if (sim) { ok.dataset.texto = ok.textContent; ok.textContent = 'Enviando…'; }
      else if (ok.dataset.texto) ok.textContent = ok.dataset.texto;
    }
  }

  function reais(v) {
    try { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
    catch (e) { return 'R$ ' + v.toFixed(2).replace('.', ','); }
  }

  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }

  carregar();
})();
