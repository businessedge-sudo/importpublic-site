// Import Public : site public (clients)
(function () {
  const { sb, cfg, fcfa, date, joursRestants, esc, normTel, waLien, ETAPES_CAMPAGNE, ETAPES_DEMANDE, nomPays, optionsPays, listeRegions,
          lib, badge, frise, jauge, msgErreur, toast, compresserImage, urlImageCampagne, occupe, txtVariante } = window.IA;

  const vue = document.getElementById('vue');
  const etat = { session: null, profil: null, ac: null, groupeur: null, canal: null, recherche: '', points: null };
  // Alertes du téléphone, cloche et application installable (commun/notifs.js)
  const notifs = window.IP_NOTIFS({ origine: 'site', getSession: () => etat.session, getProfil: () => etat.profil,
    surNotif: (n) => { if (n.lien === '#/messages') majPointMessages(); } });
  const chat = window.IP_CHAT({ equipe: false });

  // ------------------------------------------------------------------
  // Lien de parrainage : https://importpublic.com/?ac=CODE
  // On garde le PREMIER lien cliqué pendant 30 jours (pas de « vol » de dernière minute).
  // Stocké uniquement sur ce téléphone : un code, une date et un identifiant aléatoire.
  // ------------------------------------------------------------------
  const DUREE_PARRAINAGE = 30 * 86400000;
  const memo = {
    lire(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    ecrire(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* navigation privée */ } }
  };
  function capterParrainage() {
    const p = new URLSearchParams(location.search);
    const code = (p.get('ac') || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,12}$/.test(code)) return;
    let visiteur = memo.lire('ip_visiteur');
    if (!visiteur) {
      visiteur = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'v' + Date.now() + Math.random().toString(36).slice(2);
      memo.ecrire('ip_visiteur', visiteur);
    }
    const actuel = memo.lire('ip_parrain');
    if (!actuel || Date.now() - actuel.t > DUREE_PARRAINAGE) memo.ecrire('ip_parrain', { code, t: Date.now() });
    sb.rpc('enregistrer_visite', { p_code: code, p_visiteur: visiteur }).then(() => {}, () => {});
    p.delete('ac');
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : '') + location.hash);
  }
  // Lien de suivi d'une campagne de communication : https://importpublic.com/?src=code
  // On garde le DERNIER lien cliqué pendant 30 jours, pour compter visites, comptes et commandes par lien.
  function capterSource() {
    const p = new URLSearchParams(location.search);
    // Lien d'un représentant de boutique (formule Entreprise) : ?rep=CODE
    const rep = (p.get('rep') || '').trim().toLowerCase();
    if (/^[a-z0-9-]{3,40}$/.test(rep)) {
      memo.ecrire('ip_rep', { code: rep, t: Date.now() });
      p.delete('rep');
      history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : '') + location.hash);
    }
    const code = (p.get('src') || '').trim().toLowerCase();
    if (!/^[a-z0-9-]{2,40}$/.test(code)) return;
    let visiteur = memo.lire('ip_visiteur');
    if (!visiteur) {
      visiteur = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'v' + Date.now() + Math.random().toString(36).slice(2);
      memo.ecrire('ip_visiteur', visiteur);
    }
    memo.ecrire('ip_src', { code, t: Date.now() });
    sb.rpc('enregistrer_visite_lien', { p_code: code, p_visiteur: visiteur }).then(() => {}, () => {});
    p.delete('src');
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : '') + location.hash);
  }
  const sourceValide = () => {
    const x = memo.lire('ip_src');
    return x && Date.now() - x.t <= DUREE_PARRAINAGE ? x.code : null;
  };
  const attribuerSource = (ids) => {
    const rep = memo.lire('ip_rep');
    if (rep && Date.now() - rep.t <= DUREE_PARRAINAGE) sb.rpc('attribuer_representant', { p_code: rep.code, p_commande: ids.commande || null, p_demande: ids.demande || null }).then(() => {}, () => {});
    const code = sourceValide();
    if (code) sb.rpc('attribuer_source', { p_code: code, p_commande: ids.commande || null, p_demande: ids.demande || null }).then(() => {}, () => {});
  };
  const parrainValide = () => {
    const x = memo.lire('ip_parrain');
    return x && Date.now() - x.t <= DUREE_PARRAINAGE ? x : null;
  };

  // ------------------------------------------------------------------
  // Démarrage
  // ------------------------------------------------------------------
  async function demarrer() {
    capterParrainage();
    capterSource();
    const { data } = await sb.auth.getSession();
    etat.session = data.session;
    await Promise.all([chargerProfil(), chargerGroupeur()]);
    majEntete();
    brancherRecherche();
    notifs.demarrer();
    majPointMessages();

    // Jamais d'appel Supabase attendu DANS ce rappel (blocage du verrou d'auth) : on diffère.
    sb.auth.onAuthStateChange((evt, session) => {
      etat.session = session;
      if (evt === 'PASSWORD_RECOVERY') { setTimeout(() => { location.hash = '#/reinitialiser'; }, 0); return; }
      if (evt === 'SIGNED_IN' || evt === 'SIGNED_OUT' || evt === 'USER_UPDATED') {
        setTimeout(async () => {
          await chargerProfil(); majEntete();
          if (evt !== 'USER_UPDATED') { notifs.demarrer(); majPointMessages(); }
          if (evt === 'SIGNED_OUT') router();
        }, 0);
      }
    });

    window.addEventListener('hashchange', router);
    router();
  }

  async function chargerProfil() {
    etat.profil = null;
    etat.ac = null;
    if (!etat.session) { etat.mesMarchands = []; await chargerFonctions(); return; }
    const uid = etat.session.user.id;
    const [p, a] = await Promise.all([
      sb.from('profils').select('*').eq('id', uid).maybeSingle(),
      sb.from('ambassadeurs').select('*').eq('id', uid).maybeSingle()
    ]);
    etat.profil = p.data;
    etat.ac = a.data || null;
    await Promise.all([chargerFonctions(), marchands.chargerMesMarchands()]);
  }

  // Fonctionnalités ouvertes pour ce visiteur (cachées, en test pour l'admin et les testeurs, ou ouvertes à tous)
  async function chargerFonctions() {
    const { data } = await sb.rpc('mes_fonctionnalites');
    etat.fonctions = data || [];
  }

  // Transport entre villes : prix selon la grille (zone × taille), 0 si même ville, null si pas encore desservi
  const cacheTransport = {};
  async function prixTransport(depart, arrivee, taille, qte) {
    const k = [depart, arrivee, taille, qte].join('|');
    if (!(k in cacheTransport)) {
      const { data, error } = await sb.rpc('f_frais_transport', { p_depart: depart || 'Lomé', p_arrivee: arrivee || 'Lomé', p_taille: taille || 'petit', p_qte: qte || 1 });
      cacheTransport[k] = error ? null : data;
    }
    return cacheTransport[k];
  }
  const memeVille = (a, b) => String(a || 'Lomé').trim().toLowerCase() === String(b || 'Lomé').trim().toLowerCase();
  const villePoint = (id) => (((etat.points || []).find((p) => p.id === id) || {}).ville) || 'Lomé';

  async function chargerPoints() {
    if (etat.points) return etat.points;
    const { data } = await sb.from('points_retrait').select('id,nom,ville,region,adresse,horaires,principal')
      .eq('actif', true).order('principal', { ascending: false }).order('nom');
    etat.points = data || [];
    return etat.points;
  }

  async function chargerGroupeur() {
    const { data } = await sb.from('groupeurs').select('*').eq('type', 'plateforme').order('created_at').limit(1).maybeSingle();
    etat.groupeur = data;
    const wa = document.getElementById('wa-flottant');
    if (data && data.whatsapp) {
      wa.href = waLien(data.whatsapp, 'Bonjour Import Public, ');
      wa.hidden = false;
      const bc = document.getElementById('bande-contact');
      bc.textContent = 'WhatsApp ' + telLisible(data.whatsapp);
      bc.href = waLien(data.whatsapp, 'Bonjour Import Public, ');
      bc.hidden = false;
    }
  }

  function majEntete() {
    const zone = document.getElementById('entete-compte');
    const I = window.ICO;
    zone.innerHTML = (etat.session ? '<span id="cloche"></span>' : '') + (etat.session
      ? `<a class="lien-compte" href="#/compte">${I.utilisateur}<span>${esc((etat.profil && etat.profil.nom_complet || 'Mon compte').split(' ')[0])}</span>${I.chevron}</a>`
      : `<a class="lien-compte" href="#/compte">${I.utilisateur}<span>Se connecter</span></a>`);
    notifs.dessinerCloche();
  }

  // Pastille « nouveau message » sur l'onglet Messages
  async function majPointMessages() {
    let nouveau = false;
    if (etat.session) {
      const { data } = await sb.from('conversations').select('dernier_msg_le,lu_client_le,dernier_de_equipe')
        .eq('client_id', etat.session.user.id).maybeSingle();
      nouveau = !!(data && data.dernier_de_equipe && new Date(data.dernier_msg_le) > new Date(data.lu_client_le));
    }
    document.querySelectorAll('[data-onglet="messages"]').forEach((a) => {
      let pt = a.querySelector('.point-nouveau');
      if (nouveau && !pt) { pt = document.createElement('span'); pt.className = 'point-nouveau'; pt.setAttribute('aria-label', 'Nouveau message'); a.appendChild(pt); }
      if (!nouveau && pt) pt.remove();
    });
  }

  function brancherRecherche() {
    const f = document.getElementById('recherche-entete');
    const champ = document.getElementById('champ-recherche');
    const appliquer = () => {
      etat.recherche = champ.value;
      if (location.hash.replace(/^#\/?/, '') !== '') { location.hash = '#/'; return; }
      const m = document.getElementById('recherche-mobile'); if (m) m.value = champ.value;
      filtrer();
    };
    champ.addEventListener('input', () => { if (location.hash.replace(/^#\/?/, '') === '') appliquer(); });
    f.addEventListener('submit', (ev) => { ev.preventDefault(); appliquer();
      const o = document.getElementById('offres'); if (o) o.scrollIntoView({ behavior: 'smooth' }); });
  }

  // ------------------------------------------------------------------
  // Routeur (#/chemin/param?cle=valeur)
  // ------------------------------------------------------------------
  function router() {
    if (etat.canal) { sb.removeChannel(etat.canal); etat.canal = null; }
    const brut = location.hash.replace(/^#\/?/, '');
    const [chemin, qs] = brut.split('?');
    const morceaux = chemin.split('/').filter(Boolean);
    const params = new URLSearchParams(qs || '');
    // Invitation à rejoindre une boutique en attente (ex. retour après confirmation de l'e-mail) : on y revient une fois connecté
    if (etat.session && morceaux[0] !== 'invitation' && morceaux[0] !== 'compte') {
      const inv = memo.lire('ip_invit');
      if (inv) { location.hash = '#/invitation/' + inv; return; }
    }
    const onglet = { '': 'disponible', groupages: 'campagnes', campagne: 'campagnes', disponible: 'disponible', article: 'disponible', 'sur-mesure': 'sur-mesure', demande: 'colis',
                     commande: 'colis', colis: 'colis', compte: 'compte', reinitialiser: 'compte',
                     ambassadeur: 'compte', ac: 'compte', messages: 'messages', document: 'messages', avis: 'colis', suivi: 'colis', ...marchands.onglets, ...envois.onglets }[morceaux[0] || ''];
    document.querySelectorAll('.nav-bas a, .nav-haut a').forEach((a) => a.classList.toggle('actif', a.dataset.onglet === onglet));
    // Bouton WhatsApp flottant sur toutes les pages (sauf la messagerie, qui a sa propre zone de saisie)
    const avecWa = !!(etat.groupeur && etat.groupeur.whatsapp) && morceaux[0] !== 'messages';
    document.getElementById('wa-flottant').hidden = !avecWa;
    document.body.classList.toggle('avec-wa', avecWa);
    window.scrollTo(0, 0);

    const routes = {
      '': vueDisponible, groupages: vueAccueil, campagne: vueCampagne, commande: vueCommande, 'sur-mesure': vueSurMesure,
      disponible: vueDisponible, article: vueArticle,
      demande: vueDemande, colis: vueColis, compte: vueCompte, reinitialiser: vueReinitialiser, messages: vueMessages,
      document: vueDocument, avis: vueAvis, suivi: vueSuivi, ...espaceAC.routes, ...marchands.routes, ...envois.routes
    };
    const f = routes[morceaux[0] || ''] || vueAccueil;
    vue.innerHTML = '<div class="chargement">Chargement…</div>';
    Promise.resolve(f(morceaux[1], params, morceaux)).catch((e) => {
      vue.innerHTML = `<div class="carte"><div class="alerte alerte-ko">${esc(msgErreur(e))}</div>
        <button class="btn btn-second" onclick="location.reload()">Réessayer</button></div>`;
    });
  }

  // Redirige vers la connexion si besoin, puis revient à la page demandée
  function exigerCompte() {
    if (etat.session) return true;
    location.hash = '#/compte?retour=' + encodeURIComponent(location.hash.slice(1) || '/');
    return false;
  }

  // ------------------------------------------------------------------
  // Accueil : campagnes en cours
  // ------------------------------------------------------------------
  async function vueAccueil() {
    const [{ data, error }, lome] = await Promise.all([
      sb.from('campagnes')
        .select('id,titre,prix_unitaire,prix_reference,frais_douane_unitaire,type_prix,date_cloture,ouverte_le,created_at,mode_transport,statut,image_url,accroche')
        .neq('statut', 'brouillon').order('date_cloture', { ascending: true }).limit(60),
      chargerArticles(12)
    ]);
    if (error) throw error;

    const ouvertes = data.filter((c) => c.statut === 'ouverte' && new Date(c.date_cloture) > new Date());
    const autres = data.filter((c) => !ouvertes.includes(c) && !['terminee', 'echec_quota'].includes(c.statut));
    const g = etat.groupeur || {};
    const vitrine = ouvertes.filter((c) => c.image_url).slice(0, 4);
    // Badge de la bannière : la plus forte remise RÉELLE (prix habituel renseigné par l'équipe)
    const remiseMax = ouvertes.reduce((m, c) => Math.max(m, remiseDe(c)), 0);
    const I = window.ICO;

    vue.innerHTML = `
      <section class="hero">
        <div class="hero-texte">
          <h1>Achetez en Chine, <span>recevez chez vous.</span></h1>
          <p class="hero-sous-titre"><b>Vos produits préférés commandés en Chine et livrés à Lomé, à des prix compétitifs.</b><br>
            Payez avec T-Money ou Flooz et suivez votre colis à chaque étape.</p>
          <div class="boutons">
            <a class="btn btn-hero" href="#offres" id="voir-offres">${I.panier}Découvrir les offres${I.fleche}</a>
            <a class="btn btn-hero-second" href="#/sur-mesure">${I.crayon}Commander un produit sur mesure</a>
          </div>
        </div>
        <div class="hero-scene" aria-hidden="true">
          <svg class="hero-trajet" viewBox="0 0 600 320" preserveAspectRatio="none"><path d="M10 300 C 120 120, 260 60, 420 40" /></svg>
          <span class="hero-avion">${I.avion}</span>
          <div class="hero-podium"></div>
          <div class="hero-produits n${vitrine.length}">${vitrine.map((c) =>
            `<span style="background-image:url('${esc(urlImageCampagne(c.image_url))}')"></span>`).join('')}</div>
          <div class="hero-badge">${remiseMax >= 10 ? `<small>Jusqu'à</small><b>-${remiseMax}%</b>` : `<small>Payez en</small><b>F CFA</b>`}</div>
        </div>
      </section>

      <a class="bandeau-dispo" href="#/">Vous voulez un article tout de suite ? <b>Voir les articles disponibles au Togo</b>${window.ICO.fleche}</a>

      <div class="titre-section" id="offres">
        <h2><span class="ico-titre flamme">${I.flamme}</span>Commandes groupées depuis la Chine</h2>
        <span class="discret">${ouvertes.length} commande${ouvertes.length > 1 ? 's' : ''} groupée${ouvertes.length > 1 ? 's' : ''}</span>
      </div>
      <div class="recherche-mobile"><span>${I.loupe}</span><input id="recherche-mobile" type="search" placeholder="Rechercher un produit…" aria-label="Rechercher un produit"></div>
      ${ouvertes.length ? `<div class="liste-campagnes" id="grille">${ouvertes.map(carteCampagne).join('')}</div>
        <p class="vide" id="aucun-resultat" hidden>Aucun produit ne correspond. <a href="#/sur-mesure">Demandez-le sur mesure</a>.</p>
        <a class="cta-sur-mesure" href="#/sur-mesure">
          <span class="cta-ico">${I.loupe}</span>
          <span class="cta-texte"><b>Vous ne trouvez pas ce que vous cherchez ?</b>
            <span>Dites-nous ce que vous voulez : un téléphone, des chaussures, une machine, des pièces… Nous le trouvons en Chine pour vous et vous envoyons notre meilleur prix.</span></span>
          <span class="btn cta-btn">Faire ma demande${I.fleche}</span>
        </a>
        ${(etat.fonctions || []).includes('marchands') ? `<a class="cta-sur-mesure cta-vendre" href="#/vendre">
          <span class="cta-ico">${I.colis}</span>
          <span class="cta-texte"><b>Vous vendez ou organisez des groupages ?</b>
            <span>Ouvrez votre boutique sur Import Public : paiement sécurisé, service client et livraison partout au Togo. Inscription gratuite.</span></span>
          <span class="btn cta-btn">Vendre sur Import Public${I.fleche}</span>
        </a>` : ''}`
        : `<div class="carte vide"><p><b>Aucune commande groupée ouverte pour le moment.</b></p>
           <p>Vous cherchez un produit précis ? Faites une demande sur mesure.</p>
           <a class="btn" href="#/sur-mesure">Demander un produit</a></div>`}

      <section class="bloc-etapes">
        <h2><span class="ico-titre fusee">${I.fusee}</span>Comment ça marche ?</h2>
        <ol class="etapes">
          <li><span class="etape-ico jaune">${I.sac}</span><div><b>Choisissez votre produit</b><span>Réservez une place dans une commande groupée.</span></div></li>
          <li><span class="etape-ico bleu">${I.telephone}</span><div><b>Payez en F CFA</b><span>Utilisez T-Money ou Flooz.</span></div></li>
          <li><span class="etape-ico bleu">${I.avion}</span><div><b>Nous importons votre commande</b><span>Suivez son acheminement.</span></div></li>
          <li><span class="etape-ico brun">${I.colis}</span><div><b>Récupérez votre colis à Lomé</b><span>Recevez une notification WhatsApp.</span></div></li>
        </ol>
      </section>

      <section class="bloc-bas">
        <div class="carte bloc-garanties-carte">
          <h2><span class="ico-titre vert">${I.bouclier}</span>Nos garanties</h2>
          <ul class="garanties">
            <li>${I.coche}Paiement direct à Import Public (T-Money, Flooz)</li>
            <li>${I.coche}Remboursé si le quota n'est pas atteint</li>
            <li>${I.coche}Prix affiché clair, sans frais cachés</li>
            <li>${I.coche}Suivi de commande à chaque étape</li>
          </ul>
        </div>
        <div class="bloc-question">
          <span class="question-ico">${I.casque}</span>
          <div>
            <p class="question-titre">Une question avant de commander&nbsp;?</p>
            <p>Une vraie personne vous répond sur WhatsApp, avant et après votre achat.</p>
            ${g.whatsapp ? `<p class="numero-contact">${esc(telLisible(g.whatsapp))}</p>` : ''}
          </div>
        </div>
        <div class="bloc-alerte">
          <p class="alerte-titre">${I.message}Restez informé des meilleures offres&nbsp;!</p>
          <p>Recevez nos nouvelles commandes groupées directement sur WhatsApp.</p>
          ${g.whatsapp ? `<a class="btn btn-blanc" target="_blank" rel="noopener" href="${waLien(g.whatsapp, 'Bonjour Import Public, je souhaite recevoir vos nouvelles offres sur WhatsApp.')}">Recevoir les offres</a>` : ''}
          <span class="cadeau" aria-hidden="true">${I.colis}</span>
        </div>
      </section>

      ${autres.length ? `<div class="titre-section"><h2>Commandes bouclées, en route vers Lomé</h2></div>
        <div class="carte grille-lignes">${autres.map((c) => `
          <a class="ligne" href="#/campagne/${c.id}">
            <div class="vignette" style="background-image:url('${esc(urlImageCampagne(c.image_url))}')"></div>
            <div style="flex:1"><div class="ligne-titre">${esc(c.titre)}</div><small>${esc(lib(c.mode_transport))}</small></div>
            ${badge(c.statut)}</a>`).join('')}</div>` : ''}`;

    document.getElementById('voir-offres').addEventListener('click', (ev) => {
      ev.preventDefault();
      document.getElementById('offres').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    const mobile = document.getElementById('recherche-mobile');
    mobile.value = etat.recherche || '';
    mobile.addEventListener('input', () => { etat.recherche = mobile.value; document.getElementById('champ-recherche').value = mobile.value; filtrer(); });
    filtrer();
  }

  // Filtre la grille selon la recherche (en-tête sur ordinateur, champ dans la page sur téléphone)
  function filtrer() {
    const grille = document.getElementById('grille');
    if (!grille) return;
    const q = (etat.recherche || '').trim().toLowerCase();
    let n = 0;
    grille.querySelectorAll('.campagne').forEach((el) => { const ok = !q || el.dataset.titre.includes(q); el.hidden = !ok; if (ok) n++; });
    document.querySelectorAll('#grille-lome .campagne').forEach((el) => { const ok = !q || el.dataset.titre.includes(q); el.hidden = !ok; if (ok) n++; });
    const vide = document.getElementById('aucun-resultat');
    if (vide) vide.hidden = n > 0;
  }

  const remiseDe = (c) => (c.prix_reference && c.prix_reference > c.prix_unitaire
    ? Math.round(100 * (1 - c.prix_unitaire / c.prix_reference)) : 0);
  const personnes = (n) => (n > 1 ? `${n} personnes ont réservé !` : n === 1 ? '1 personne a réservé' : 'Soyez le premier à réserver !');
  // +22897715025 -> +228 97 71 50 25
  const telLisible = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length === 11 && d.startsWith('228') ? '+228 ' + d.slice(3).replace(/(\d{2})(?=\d)/g, '$1 ') : (t || ''); };

  // Galerie de photos d'une campagne : glisser du doigt, flèches, miniatures
  function galeriePhotos(c) {
    const imgs = (Array.isArray(c.images) && c.images.length ? c.images : (c.image_url ? [c.image_url] : [])).map(urlImageCampagne);
    if (!imgs.length) return '';
    if (imgs.length === 1) return `<img src="${esc(imgs[0])}" alt="${esc(c.titre)}" class="galerie-unique">`;
    return `<div class="galerie" data-galerie>
        <div class="galerie-piste">${imgs.map((u, i) => `<img src="${esc(u)}" alt="${esc(c.titre)} · photo ${i + 1}" loading="${i ? 'lazy' : 'eager'}">`).join('')}</div>
        <button type="button" class="galerie-fleche g-prec" aria-label="Photo précédente">‹</button>
        <button type="button" class="galerie-fleche g-suiv" aria-label="Photo suivante">›</button>
        <span class="galerie-compteur">1 / ${imgs.length}</span>
      </div>
      <div class="galerie-minis">${imgs.map((u, i) => `<button type="button" data-aller="${i}" class="${i ? '' : 'actif'}" aria-label="Photo ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy"></button>`).join('')}</div>`;
  }
  function brancherGalerie() {
    const g = document.querySelector('[data-galerie]');
    if (!g) return;
    const piste = g.querySelector('.galerie-piste');
    const n = piste.children.length;
    const minis = document.querySelectorAll('.galerie-minis button');
    const courant = () => Math.round(piste.scrollLeft / piste.clientWidth);
    const aller = (i) => piste.scrollTo({ left: Math.max(0, Math.min(n - 1, i)) * piste.clientWidth, behavior: 'smooth' });
    piste.addEventListener('scroll', () => {
      const i = courant();
      g.querySelector('.galerie-compteur').textContent = `${i + 1} / ${n}`;
      minis.forEach((m, k) => m.classList.toggle('actif', k === i));
    }, { passive: true });
    g.querySelector('.g-prec').addEventListener('click', () => aller(courant() - 1));
    g.querySelector('.g-suiv').addEventListener('click', () => aller(courant() + 1));
    minis.forEach((m) => m.addEventListener('click', () => aller(Number(m.dataset.aller))));
  }

  function carteCampagne(c) {
    const I = window.ICO;
    const remise = remiseDe(c);
    return `<article class="campagne" data-titre="${esc(c.titre.toLowerCase())}">
      <a class="campagne-image" href="#/campagne/${c.id}" aria-label="${esc(c.titre)}">
        <img src="${esc(urlImageCampagne(c.image_url))}" alt="" loading="lazy">
        ${remise >= 5 ? `<span class="pastille-remise">-${remise}%</span>` : ''}
</a>
      <div class="campagne-corps">
        <a class="campagne-titre" href="#/campagne/${c.id}">${esc(c.titre)}</a>
        ${c.accroche ? `<p class="accroche petite">${esc(c.accroche)}</p>` : ''}
        ${window.IA.blocPrix(c)}
        ${window.IA.delaiCampagne(c, true)}
        <a class="btn btn-large btn-reserver" href="#/campagne/${c.id}">${I.panier}Réserver ma part</a>
      </div></article>`;
  }

  // ------------------------------------------------------------------
  // Détail d'une campagne + commande
  // ------------------------------------------------------------------
  async function vueCampagne(id) {
    const { data: c, error } = await sb.from('campagnes').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!c) { vue.innerHTML = '<div class="carte vide">Cette campagne n\'existe pas ou n\'est plus visible.</div>'; return; }

    let deja = [];
    if (etat.session) {
      const r = await sb.from('commandes').select('id,quantite,statut,variante,confirmation').eq('campagne_id', id)
        .eq('client_id', etat.session.user.id).neq('statut', 'annulee').order('created_at');
      deja = r.data || [];
    }
    const points = await chargerPoints();
    insererVendeur(c.groupeur_id);
    const ouverte = c.statut === 'ouverte' && new Date(c.date_cloture) > new Date();
    const avecVariantes = (c.variantes || []).length > 0;

    vue.innerHTML = `
      <a class="retour" href="#/groupages">← Commandes groupées</a>
      <div class="deux-colonnes">
      <div class="colonne">
      <div class="carte" style="padding:0;overflow:hidden">
        ${galeriePhotos(c)}
        ${c.description ? `<div style="padding:16px"><h2>Description</h2><p style="white-space:pre-line">${esc(c.description)}</p></div>` : ''}
      </div>
      </div>
      <div class="colonne colonne-collante">
      <div class="carte">
        <div>
          <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
            <h1>${esc(c.titre)}</h1>${badge(ouverte ? 'ouverte' : c.statut)}
          </div>
          ${c.accroche ? `<p class="accroche">${esc(c.accroche)}</p>` : ''}
          ${ouverte ? `<button type="button" class="btn btn-second btn-petit btn-partage" id="partager-campagne">${window.ICO.message}Partager à un proche</button>` : ''}
          <div class="prix">${fcfa(c.prix_unitaire)}${c.prix_reference > c.prix_unitaire + (c.type_prix === 'TTC' ? 0 : (Number(c.frais_douane_unitaire) || 0)) ? ` <s class="prix-barre">${fcfa(c.prix_reference)}</s>` : ''} <small class="discret">par unité, ${c.type_prix === 'TTC' ? 'tout compris : transport et douane inclus' : 'hors taxes, transport jusqu\'à Lomé inclus'}</small></div>
          ${(() => {
            // Comparaison honnête : notre prix + la douane connue, face au prix en boutique à Lomé
            const douane = c.type_prix === 'TTC' ? 0 : (Number(c.frais_douane_unitaire) || 0);
            const cout = Number(c.prix_unitaire) + douane;
            const eco = Number(c.prix_reference) - cout;
            if (!(eco > 0) || eco / c.prix_reference < 0.05) return '';
            return `<div class="encart-economie">
              <div><span>Prix constaté à Lomé</span><b>${fcfa(c.prix_reference)}</b></div>
              <div><span>Prix Import Public</span><b>${fcfa(c.prix_unitaire)}</b></div>
              ${douane ? `<div><span>Frais de douane (à l'arrivée)</span><b>+ ${fcfa(douane)}</b></div>` : ''}
              <div class="encart-total"><span>Vous économisez</span><b>${fcfa(eco)} (-${Math.round((100 * eco) / c.prix_reference)} %)</b></div>
              <p>En échange : un peu de patience. Nous achetons en gros directement en Chine${c.mode_transport === 'maritime' ? ' et expédions par bateau' : ''}, c'est ce qui fait baisser le prix.${douane ? '' : ' Frais de douane et livraison communiqués à l\'arrivée du colis.'}</p>
            </div>`;
          })()}
          <div id="zone-jauge" style="margin:12px 0">${window.IA.delaiCampagne(c)}</div>
          <dl class="cle-valeur">
            <dt>Transport</dt><dd>${esc(lib(c.mode_transport))} ${c.mode_transport === 'aerien' ? '(environ 3 semaines après la clôture)' : '(environ 45 à 60 jours après la clôture)'}</dd>
            <dt>Clôture</dt><dd>${date(c.date_cloture, true)} · ${esc(joursRestants(c.date_cloture))}</dd>
          </dl>
        </div>
      </div>
      <div id="zone-commande"></div>
      </div>
      </div>`;
    brancherGalerie();
    const bPartC = document.getElementById('partager-campagne');
    if (bPartC) bPartC.addEventListener('click', () => window.IA.partagerCampagne(c, etat.ac && etat.ac.statut === 'actif' ? etat.ac.code : null));

    const zone = document.getElementById('zone-commande');
    const listeDeja = deja.length ? `<div class="carte"><h2>Vos réservations</h2>${deja.map((o) => `
        <a class="ligne" href="#/commande/${o.id}"><div style="flex:1;min-width:0"><div class="ligne-titre">${o.quantite} unité(s)${
          txtVariante(o.variante) ? ' · ' + esc(txtVariante(o.variante)) : ''}</div></div>
          ${badge(o.confirmation === 'en_attente_client' ? 'a_confirmer' : o.statut)}</a>`).join('')}</div>` : '';
    if (!ouverte) {
      zone.innerHTML = listeDeja + `<div class="carte"><div class="alerte alerte-info">Cette campagne n'accepte plus de commandes.</div></div>`;
    } else if (deja.length && !avecVariantes) {
      zone.innerHTML = listeDeja;
    } else {
      zone.innerHTML = listeDeja + `<div class="carte" id="form-reserver">
        <h2>${deja.length ? 'Réserver une autre variante' : 'Réserver'}</h2>
        ${champsCommande(c, points)}
        <button class="btn btn-large" id="btn-commander">${etat.session ? 'Réserver et payer' : 'Se connecter pour réserver'}</button>
        <p class="aide" style="margin-top:10px">Si le quota n'est pas atteint à la clôture, vous êtes remboursé.</p>
      </div>`;
      const form = document.getElementById('form-reserver');
      brancherChamps(form, c);
      document.getElementById('btn-commander').addEventListener('click', (ev) => {
        if (!exigerCompte()) return;
        const choix = lireChamps(form);
        if (choix.manque) { toast('Choisissez : ' + choix.manque, 'ko'); return; }
        occupe(ev.currentTarget, async () => {
          const { data, error } = await sb.from('commandes')
            .insert({ campagne_id: c.id, client_id: etat.session.user.id, quantite: choix.quantite, variante: choix.variante, point_id: choix.point })
            .select('id').single();
          if (error) {
            toast(/duplicate|unique/i.test(error.message) ? 'Vous avez déjà réservé cette variante : modifiez la quantité dans votre commande.' : msgErreur(error), 'ko');
            return;
          }
          attribuerSource({ commande: data.id });
          location.hash = '#/commande/' + data.id;
        });
      });
    }

    // Jauge en temps réel
    etat.canal = sb.channel('campagne-' + id)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'campagnes', filter: 'id=eq.' + id },
        (p) => { const z = document.getElementById('zone-jauge'); if (z && p.new.date_cloture) z.innerHTML = window.IA.delaiCampagne({ ...c, ...p.new }); })
      .subscribe();
  }

  // ------------------------------------------------------------------
  // Disponible à Lomé : articles trouvés chez nos fournisseurs locaux
  // (commande -> confirmation du stock et devis -> paiement -> retrait ou livraison avec code)
  // ------------------------------------------------------------------
  const delaiTexte = (h) => `${Number(h) || 48} h`;
  async function chargerArticles(limite) {
    let q = sb.from('offres').select('id,titre,accroche,prix,prix_reference,image_url,images,delai_heures,statut,categorie,mise_en_avant')
      .eq('statut', 'active').order('mise_en_avant', { ascending: false }).order('created_at', { ascending: false });
    if (limite) q = q.limit(limite);
    const { data, error } = await q;
    if (error) { console.warn('Articles indisponibles', error); return []; }
    return data || [];
  }
  const economie = (o) => {
    const ref = Number(o.prix_reference) || 0; const eco = ref > o.prix ? ref - o.prix : 0;
    const pct = eco ? Math.round((100 * eco) / ref) : 0;
    return pct >= 5 ? { eco, pct, ref } : null;
  };
  const blocPrixArticle = (o) => {
    const e = economie(o);
    return `<div class="bloc-prix petit">
      <div class="bp-haut"><span class="bp-prix">${fcfa(o.prix)}</span>
        ${e ? `<span class="bp-avant"><small>Ailleurs</small><s>${fcfa(e.ref)}</s></span>` : ''}</div>
      <div class="bp-ht">Tout compris · hors livraison</div>
      ${e ? `<div class="bp-eco"><span class="bp-long">Vous économisez</span><span class="bp-court">Économie</span><b>${fcfa(e.eco)}</b><em>-${e.pct} %</em></div>` : ''}
    </div>`;
  };
  function carteArticle(o) {
    const I = window.ICO;
    const e = economie(o);
    return `<article class="campagne carte-lome" data-titre="${esc(o.titre.toLowerCase())}">
      <a class="campagne-image" href="#/article/${o.id}" aria-label="${esc(o.titre)}">
        <img src="${esc(urlImageCampagne(o.image_url))}" alt="" loading="lazy">
        <span class="pastille-rapide">${I.camion}${delaiTexte(o.delai_heures)}</span>
        ${e ? `<span class="pastille-remise">-${e.pct}%</span>` : ''}
      </a>
      <div class="campagne-corps">
        <a class="campagne-titre" href="#/article/${o.id}">${esc(o.titre)}</a>
        ${o.accroche ? `<p class="accroche petite">${esc(o.accroche)}</p>` : ''}
        ${blocPrixArticle(o)}
        <a class="btn btn-large btn-reserver" href="#/article/${o.id}">${I.panier}Commander</a>
      </div></article>`;
  }

  async function vueDisponible() {
    const articles = await chargerArticles();
    const cats = [...new Set(articles.map((o) => o.categorie).filter(Boolean))].sort();
    const I = window.ICO;
    vue.innerHTML = `
      <section class="intro intro-lome">
        <h1>Achetez en toute confiance, <span>recevez chez vous.</span></h1>
        <p><b>Votre argent est protégé : le vendeur n'est payé qu'une fois votre article reçu.</b>
          Payez par T-Money ou Flooz, suivez votre commande à chaque étape, retrait au point de votre choix ou livraison.</p>
      </section>
      <div class="titre-section"><h2>Disponible tout de suite</h2><span class="discret">Articles déjà au Togo, vendus par nos boutiques et par Import Public</span></div>
      ${cats.length > 1 ? `<div class="filtres filtres-lome"><button class="actif" data-cat="">Tout</button>${cats.map((c) => `<button data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      ${articles.length ? `<div class="liste-campagnes" id="grille-dispo">${articles.map((o) => carteArticle(o).replace('<article class="campagne carte-lome"', `<article class="campagne carte-lome" data-cat="${esc(o.categorie || '')}"`)).join('')}</div>`
        : `<div class="carte vide"><p><b>Aucun article disponible pour le moment.</b></p><p>Revenez bientôt, ou découvrez nos commandes groupées.</p><a class="btn" href="#/groupages">Voir les commandes groupées</a></div>`}
      <a class="cta-sur-mesure" href="#/groupages">
        <span class="cta-ico">${I.avion || I.colis}</span>
        <span class="cta-texte"><b>Commander depuis la Chine, moins cher</b>
          <span>Rejoignez une commande groupée : plus nous sommes nombreux, plus le prix baisse. Livraison en quelques semaines.</span></span>
        <span class="btn cta-btn">Voir les commandes groupées${I.fleche}</span>
      </a>
      ${(etat.fonctions || []).includes('marchands') ? `<a class="cta-sur-mesure cta-vendre" href="#/vendre">
        <span class="cta-ico">${I.colis}</span>
        <span class="cta-texte"><b>Vous vendez des articles ?</b>
          <span>Ouvrez votre boutique en ligne sur Import Public : 1 mois gratuit, paiement sécurisé, service client et livraison partout au Togo.</span></span>
        <span class="btn cta-btn">Ouvrir ma boutique${I.fleche}</span>
      </a>` : ''}
      <section class="bloc-etapes">
        <h2><span class="ico-titre fusee">${I.fusee}</span>Comment ça marche ?</h2>
        <ol class="etapes">
          <li><span class="etape-ico jaune">${I.panier}</span><div><b>Vous commandez</b><span>En quelques secondes, depuis votre téléphone.</span></div></li>
          <li><span class="etape-ico bleu">${I.coche}</span><div><b>Nous confirmons</b><span>Disponibilité vérifiée et prix final envoyé, en général dans la journée.</span></div></li>
          <li><span class="etape-ico bleu">${I.telephone}</span><div><b>Vous payez</b><span>Par Mobile Money, en toute sécurité.</span></div></li>
          <li><span class="etape-ico brun">${I.camion}</span><div><b>Vous recevez</b><span>Livraison chez vous ou retrait, avec votre code personnel.</span></div></li>
        </ol>
      </section>`;
    vue.querySelectorAll('[data-cat]').forEach((b) => b.tagName === 'BUTTON' && b.addEventListener('click', () => {
      vue.querySelectorAll('.filtres-lome button').forEach((x) => x.classList.toggle('actif', x === b));
      vue.querySelectorAll('#grille-dispo .campagne').forEach((el) => { el.hidden = !!b.dataset.cat && el.dataset.cat !== b.dataset.cat; });
    }));
  }

  async function vueArticle(id) {
    const { data: o, error } = await sb.from('offres').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!o || o.statut === 'archivee' || o.statut === 'brouillon') {
      vue.innerHTML = `<div class="carte vide"><p>Cet article n'est plus disponible.</p><a class="btn" href="#/disponible">Voir les autres articles</a></div>`; return;
    }
    const points = await chargerPoints();
    insererVendeur(o.groupeur_id);
    { const mv = await marchands.marchandDe(o.groupeur_id); etat.villeArticle = (mv && mv.ville) || 'Lomé'; }
    const dispo = o.statut === 'active';
    const e = economie(o);
    const g = etat.groupeur || {};
    const I = window.ICO;
    vue.innerHTML = `
      <a class="retour" href="#/disponible">← Disponible tout de suite</a>
      <div class="deux-colonnes">
      <div class="colonne">
      <div class="carte" style="padding:0;overflow:hidden">
        ${galeriePhotos(o)}
        ${o.description ? `<div style="padding:16px"><h2>Description</h2><p style="white-space:pre-line">${esc(o.description)}</p></div>` : ''}
      </div>
      </div>
      <div class="colonne colonne-collante">
      <div class="carte">
        <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
          <h1>${esc(o.titre)}</h1>${dispo ? `<span class="badge badge-ok">Disponible</span>` : `<span class="badge badge-alerte">Épuisé</span>`}
        </div>
        ${o.accroche ? `<p class="accroche">${esc(o.accroche)}</p>` : ''}
        <div class="prix">${fcfa(o.prix)}${e ? ` <s class="prix-barre">${fcfa(e.ref)}</s>` : ''} <small class="discret">par pièce, tout compris. Seule la livraison à domicile, si vous la choisissez, est en plus.</small></div>
        ${e ? `<div class="encart-economie">
            <div><span>Prix constaté ailleurs à Lomé</span><b>${fcfa(e.ref)}</b></div>
            <div><span>Prix Import Public</span><b>${fcfa(o.prix)}</b></div>
            <div class="encart-total"><span>Vous économisez</span><b>${fcfa(e.eco)} (-${e.pct} %)</b></div></div>` : ''}
        <div class="encart-rapide">${I.camion}<div><b>Expédié depuis ${esc(etat.villeArticle || 'Lomé')} · prêt sous ${delaiTexte(o.delai_heures)} après paiement</b><span>Retrait dans le point de votre choix, partout au Togo où nous sommes présents, avec votre code personnel. Vous pouvez aussi envoyer une personne de confiance avec ce code.</span></div></div>
      </div>
      ${dispo ? `<div class="carte" id="form-article">
        <h2>Commander</h2>
        <label for="qte">Quantité</label>
        <div class="quantite"><button type="button" data-d="-1" aria-label="Moins">−</button>
          <input id="qte" type="number" inputmode="numeric" min="1" max="50" value="1"><button type="button" data-d="1" aria-label="Plus">+</button></div>
        ${points.length > 1 ? `<label for="point">Point de retrait</label>
          <select id="point">${points.map((p) => `<option value="${p.id}">${esc(p.nom)}${p.ville ? ' · ' + esc(p.ville) : ''}</option>`).join('')}</select>
          <p class="aide" id="transport-art"></p>` : ''}
        <label for="precision">Une précision ? <small class="discret">(facultatif)</small></label>
        <input id="precision" maxlength="300" placeholder="Couleur, taille, livraison souhaitée…">
        <div class="total"><span>Total</span><b id="total">${fcfa(o.prix)}</b></div>
        <button class="btn btn-large" id="btn-commander-article">${etat.session ? 'Commander' : 'Se connecter pour commander'}</button>
        <ol class="etapes-paiement" style="margin-top:12px">
          <li><b>Nous confirmons la disponibilité</b> et vous envoyons le prix final, en général dans la journée.</li>
          <li><b>Vous payez par Mobile Money</b> une fois le devis accepté. Rien à payer avant.</li>
          <li><b>Vous recevez votre article</b> chez vous ou au point de retrait, avec votre code.</li>
        </ol>
      </div>` : `<div class="carte"><div class="alerte alerte-info">Cet article est épuisé pour le moment.</div>
        ${g.whatsapp ? `<a class="btn btn-wa" target="_blank" rel="noopener" href="${waLien(g.whatsapp, 'Bonjour Import Public, prévenez-moi quand « ' + o.titre + ' » sera de nouveau disponible.')}">Me prévenir sur WhatsApp</a>` : ''}
        <a class="btn btn-second" href="#/disponible">Voir les autres articles</a></div>`}
      ${g.whatsapp ? `<button type="button" class="btn btn-second btn-petit btn-partage" id="partager-article">${I.message}Partager à un proche</button>` : ''}
      </div>
      </div>`;
    brancherGalerie();

    const bP = document.getElementById('partager-article');
    if (bP) bP.addEventListener('click', async () => {
      const lien = `${cfg.urlSite}/#/article/${o.id}`;
      const texte = `À voir : ${o.titre}, ${fcfa(o.prix)} tout compris, disponible à Lomé chez Import Public.`;
      if (navigator.share) { try { await navigator.share({ title: o.titre, text: texte, url: lien }); return; } catch { /* annulé */ } }
      window.open('https://wa.me/?text=' + encodeURIComponent(texte + '\n' + lien), '_blank', 'noopener');
    });

    const zone = document.getElementById('form-article');
    if (!zone) return;
    const qte = zone.querySelector('#qte');
    const lireQ = () => Math.min(50, Math.max(1, parseInt(qte.value, 10) || 1));
    const selPoint = zone.querySelector('#point');
    const majTotal = async () => {
      const q = lireQ();
      const dest = villePoint(selPoint ? selPoint.value : null);
      const dep = etat.villeArticle || 'Lomé';
      const tr = memeVille(dest, dep) ? 0 : await prixTransport(dep, dest, o.taille, q);
      const info = zone.querySelector('#transport-art');
      if (info) info.innerHTML = memeVille(dest, dep) ? `Retrait à ${esc(dest)} : pas de frais de transport.`
        : tr == null ? `<b>La livraison vers ${esc(dest)} n'est pas encore disponible.</b> Choisissez un point à ${esc(dep)}.`
        : `Transport ${esc(dep)} → ${esc(dest)} par le réseau Import Public : <b>${fcfa(tr)}</b>, inclus dans le total. Paiement à l'avance obligatoire entre deux villes.`;
      zone.querySelector('#total').textContent = fcfa(q * o.prix + (tr || 0));
    };
    zone.querySelectorAll('.quantite button').forEach((b) => b.addEventListener('click', () => { qte.value = Math.min(50, Math.max(1, lireQ() + Number(b.dataset.d))); majTotal(); }));
    qte.addEventListener('input', majTotal);
    if (selPoint) selPoint.addEventListener('change', majTotal);
    majTotal();
    document.getElementById('btn-commander-article').addEventListener('click', (ev) => {
      if (!exigerCompte()) return;
      const p = zone.querySelector('#point');
      occupe(ev.currentTarget, async () => {
        const { data, error: e2 } = await sb.rpc('commander_offre', {
          p_offre: o.id, p_quantite: lireQ(), p_note: zone.querySelector('#precision').value.trim() || null,
          p_point: p ? p.value : ((etat.points && etat.points[0]) || {}).id || null
        });
        if (e2) { toast(msgErreur(e2), 'ko'); return; }
        attribuerSource({ demande: data });
        toast('Commande envoyée ! Nous vérifions la disponibilité.');
        location.hash = '#/demande/' + data;
      });
    });
  }

  // ------------------------------------------------------------------
  // Champs de commande : variantes (boutons), quantité, point de retrait.
  // Partagés avec « Commander pour un client » (espace Ambassadeur).
  // ------------------------------------------------------------------
  function champsCommande(c, points) {
    const vars = c.variantes || [];
    return `${vars.map((v) => `<div class="groupe-variante"><span class="etiquette">${esc(v.nom)}</span>
        <div class="choix-variante" data-nom="${esc(v.nom)}">${(v.options || []).map((o) =>
          `<button type="button" class="option${v.options.length === 1 ? ' actif' : ''}" data-val="${esc(o)}">${esc(o)}</button>`).join('')}</div></div>`).join('')}
      <label for="qte">Quantité</label>
      <div class="quantite"><button type="button" data-d="-1" aria-label="Moins">−</button>
        <input id="qte" type="number" inputmode="numeric" min="1" value="1"><button type="button" data-d="1" aria-label="Plus">+</button></div>
      ${points.length > 1 ? `<label for="point">Point de retrait</label>
        <select id="point">${points.map((p) => `<option value="${p.id}">${esc(p.nom)}${p.ville ? ' · ' + esc(p.ville) : ''}</option>`).join('')}</select>
        <p class="aide" id="transport-camp"></p>`
        : points.length === 1 ? `<p class="aide" style="margin-top:10px">Retrait : <b>${esc(points[0].nom)}</b></p>` : ''}
      <div class="total"><span>Total à payer</span><b id="total">${fcfa(c.prix_unitaire)}</b></div>
      <p class="aide" style="margin:2px 0 0">${c.type_prix === 'TTC' ? 'Tout compris : transport et douane inclus.' : `Hors taxes. ${c.frais_douane_unitaire ? `Frais de douane : ${fcfa(c.frais_douane_unitaire)} par unité, à régler au retrait.` : 'Frais de douane communiqués à l\'arrivée du colis.'}`} Livraison à domicile possible, selon votre quartier.</p>`;
  }
  function brancherChamps(zone, c) {
    const qte = zone.querySelector('#qte');
    const selPoint = zone.querySelector('#point');
    const majTotal = async () => {
      const q = Math.max(1, parseInt(qte.value, 10) || 1);
      zone.querySelector('#total').textContent = fcfa(q * c.prix_unitaire);
      const info = zone.querySelector('#transport-camp');
      if (!info || !selPoint) return;
      const dest = villePoint(selPoint.value);
      const tr = memeVille(dest, 'Lomé') ? 0 : await prixTransport('Lomé', dest, c.taille, q);
      info.innerHTML = memeVille(dest, 'Lomé') ? 'Le colis arrive à Lomé : retrait au point choisi, ou par une personne de confiance avec votre code.'
        : `Le colis arrive à Lomé puis est acheminé à ${esc(dest)} par le réseau Import Public. Transport : <b>${tr == null ? 'communiqué à l\'arrivée' : fcfa(tr)}</b>, à régler au retrait.`;
    };
    zone.querySelectorAll('.quantite button').forEach((b) => b.addEventListener('click', () => {
      qte.value = Math.max(1, (parseInt(qte.value, 10) || 1) + Number(b.dataset.d)); majTotal();
    }));
    qte.addEventListener('input', majTotal);
    if (selPoint) selPoint.addEventListener('change', majTotal);
    majTotal();
    zone.querySelectorAll('.choix-variante').forEach((g) => g.querySelectorAll('.option').forEach((b) =>
      b.addEventListener('click', () => g.querySelectorAll('.option').forEach((x) => x.classList.toggle('actif', x === b)))));
  }
  function lireChamps(zone) {
    const variante = {};
    let manque = null;
    zone.querySelectorAll('.choix-variante').forEach((g) => {
      const s = g.querySelector('.option.actif');
      if (s) variante[g.dataset.nom] = s.dataset.val; else manque = manque || g.dataset.nom;
    });
    const p = zone.querySelector('#point');
    return { variante, manque, quantite: Math.max(1, parseInt(zone.querySelector('#qte').value, 10) || 1),
             point: p ? p.value : ((etat.points && etat.points[0]) || {}).id || null };
  }

  // Suivi détaillé : chaque étape cochée par l'équipe apparaît ici avec sa date
  const ETAPES_CLIENT = [
    ['fournisseur_paye', 'Commande passée et payée au fournisseur'],
    ['production', 'En préparation chez le fournisseur'],
    ['expedie_entrepot', 'Expédiée vers notre entrepôt en Chine'],
    ['recu_entrepot', 'Reçue et contrôlée à notre entrepôt en Chine'],
    ['consolide', 'Prête au départ chez le transitaire'],
    ['depart', 'Partie de Chine'],
    ['arrive_port', 'Arrivée à Lomé (aéroport ou port)'],
    ['dedouanement', 'Dédouanée'],
    ['retire', 'À notre entrepôt de Lomé'],
    ['distribue', 'En route vers votre point de retrait']
  ];
  async function suiviDetaille(o, c, paiements, historique) {
    const [{ data: ops }, { data: cl }] = await Promise.all([
      sb.rpc('suivi_campagne', { p_campagne: c.id }),
      sb.from('colis').select('statut,recu_le,remis_le').eq('commande_id', o.id).maybeSingle()
    ]);
    const auPoint = cl && ['recu', 'remis', 'non_recupere', 'litige'].includes(cl.statut);
    const fait = Object.fromEntries((ops || []).map((x) => [x.etape, x.fait_le]));
    const paye = (paiements || []).find((p) => p.statut === 'confirme');
    const quota = (historique || []).find((h) => h.statut === 'quota_atteint');
    const etapes = [
      ['Paiement validé', paye ? (paye.confirme_le || paye.created_at) : o.updated_at, true],
      ['Quota atteint, commande groupée confirmée', quota && quota.created_at, !!quota || c.statut !== 'ouverte'],
      ...ETAPES_CLIENT.map(([k, l]) => [l, fait[k], !!fait[k]]),
      ['Prêt au retrait', cl && cl.recu_le, auPoint || o.statut === 'livree'],
      ...(o.statut === 'livree' ? [['Colis remis', (cl && cl.remis_le) || o.recu_le, true]] : [])
    ];
    // Une étape plus loin cochée implique les précédentes
    let dernier = -1; etapes.forEach((e, i) => { if (e[2]) dernier = i; });
    return `<ol class="frise">${etapes.map(([l, d], i) => {
      const cl = i <= dernier ? 'fait' : i === dernier + 1 ? 'courant' : 'avenir';
      return `<li class="${cl}"><span class="pastille"></span><div><b>${esc(l)}</b>${d && i <= dernier ? `<small>${date(d, true)}</small>` : ''}</div></li>`;
    }).join('')}</ol>`;
  }

  // Suivi d'une demande sur mesure : devis, paiement, puis les mêmes étapes détaillées que les campagnes
  async function suiviDemandeDetaille(d, historique) {
    const [{ data: ops }, { data: cl }] = await Promise.all([
      sb.rpc('suivi_demande', { p_demande: d.id }),
      sb.from('colis').select('statut,recu_le,remis_le').eq('demande_id', d.id).maybeSingle()
    ]);
    const fait = Object.fromEntries((ops || []).map((x) => [x.etape, x.fait_le]));
    const h = {}; (historique || []).forEach((x) => { if (!h[x.statut]) h[x.statut] = x.created_at; });
    const auPoint = cl && ['recu', 'remis', 'non_recupere', 'litige'].includes(cl.statut);
    const local = !!d.offre_id;
    const etapes = [
      [local ? 'Commande reçue' : 'Demande reçue', h.nouvelle || d.created_at, true],
      [local ? 'Disponibilité confirmée, prix envoyé' : 'Prix envoyé', h.devis_envoye, !!h.devis_envoye || d.montant_devis != null],
      ['Prix accepté', h.acceptee, !!h.acceptee],
      ['Paiement validé', h.payee, !!h.payee],
      ...(local ? [['Récupéré chez notre fournisseur à Lomé', fait.recupere || h.arrivee, !!(fait.recupere || h.arrivee)]]
        : ETAPES_CLIENT.map(([k, l]) => [l, fait[k], !!fait[k]])),
      ['Prêt au retrait', cl && cl.recu_le, auPoint || d.statut === 'livree'],
      ...(d.statut === 'livree' ? [['Colis remis', (cl && cl.remis_le) || d.recu_le, true]] : [])
    ];
    let dernier = -1; etapes.forEach((e, i) => { if (e[2]) dernier = i; });
    return `<ol class="frise">${etapes.map(([l, dt], i) => {
      const cls = i <= dernier ? 'fait' : i === dernier + 1 ? 'courant' : 'avenir';
      return `<li class="${cls}"><span class="pastille"></span><div><b>${esc(l)}</b>${dt && i <= dernier ? `<small>${date(dt, true)}</small>` : ''}</div></li>`;
    }).join('')}</ol>`;
  }

  // Colis en point de retrait : où, quand, et le code à présenter
  async function blocColis(filtre) {
    const { data: cl } = await sb.from('colis').select('id,reference,statut,recu_le,remis_le,points_retrait(nom,adresse,ville,horaires,telephone),colis_codes(code)')
      .eq(filtre.col, filtre.val).maybeSingle();
    if (!cl) return null;
    const pt = cl.points_retrait || {};
    const code = (Array.isArray(cl.colis_codes) ? (cl.colis_codes[0] || {}).code : (cl.colis_codes || {}).code) || '';
    const lieu = `<dl class="cle-valeur"><dt>Point de retrait</dt><dd>${esc(pt.nom || '')}</dd>
        ${pt.adresse || pt.ville ? `<dt>Adresse</dt><dd>${esc([pt.adresse, pt.ville].filter(Boolean).join(', '))}</dd>` : ''}
        ${pt.horaires ? `<dt>Horaires</dt><dd>${esc(pt.horaires)}</dd>` : ''}
        <dt>Référence colis</dt><dd><b>${esc(cl.reference)}</b></dd></dl>`;
    const codeHtml = `<div class="code-retrait"><span>Votre code de retrait</span><b>${esc(code.replace(/(\d{3})(\d{3})/, '$1 $2'))}</b>
        <small>Ne le communiquez qu'au point de retrait, au moment de récupérer le colis.</small></div>`;
    if (cl.statut === 'remis') {
      return `<div class="carte carte-reception"><h2>Colis remis</h2><p>Remis le ${date(cl.remis_le, true)}. Merci pour votre confiance&nbsp;!</p></div>`;
    }
    if (cl.statut === 'attendu') {
      return `<div class="carte"><h2>Votre colis arrive au point de retrait</h2>
        <p class="discret">Il est arrivé à Lomé et part vers votre point de retrait. Vous serez prévenu dès qu'il y est.</p>${lieu}${codeHtml}</div>`;
    }
    if (cl.statut === 'non_recupere' || cl.statut === 'litige') {
      const g = etat.groupeur || {};
      return `<div class="carte"><h2>${esc(lib(cl.statut))}</h2>${lieu}${codeHtml}
        ${g.whatsapp ? `<a class="btn btn-wa" target="_blank" rel="noopener" href="${waLien(g.whatsapp, 'Bonjour Import Public, au sujet de mon colis ' + cl.reference + ' : ')}">Nous écrire sur WhatsApp</a>` : ''}</div>`;
    }
    return `<div class="carte carte-reception"><h2>${window.ICO.coche}Prêt au retrait&nbsp;!</h2>
      <p>Présentez ce code au point de retrait pour récupérer votre colis.</p>${codeHtml}${lieu}</div>`;
  }

  // ------------------------------------------------------------------
  // Bloc de paiement par numéro marchand
  // ------------------------------------------------------------------
  // Message WhatsApp prêt à envoyer : montant + référence client déjà écrits
  const texteWaPaiement = (montant) => 'Bonjour, je souhaite payer ma commande de ' + fcfa(montant) + ' :\n'
    + (etat.detailsPaiement ? etat.detailsPaiement + '\n' : '')
    + (etat.profil && etat.profil.reference ? 'Référence client : ' + etat.profil.reference + '\n' : '') + 'Pouvez-vous m\'aider ?';
  const aideWaPaiement = (montant) => {
    const g = etat.groupeur || {};
    return g.whatsapp ? `<p class="aide-paiement-wa">Vous ne vous en sortez pas ? <a target="_blank" rel="noopener" href="${waLien(g.whatsapp, texteWaPaiement(montant))}">Écrivez-nous sur WhatsApp</a>, votre message est déjà prêt et nous vous guidons.</p>` : '';
  };

  // Détails lisibles pour le message WhatsApp : produit, quantité, options choisies
  const detailsArticle = (nom, quantite, variante) => [String(nom || '').slice(0, 80),
    'Quantité : ' + quantite + ' pièce' + (quantite > 1 ? 's' : ''),
    ...Object.entries(variante && typeof variante === 'object' ? variante : {}).map(([k, v]) => k + ' : ' + v)].join('\n');

  // Montant à recopier sur la page de paiement (lien à montant libre)
  const blocMontantASaisir = (montant) => `<div class="montant-saisir"><span>Montant à saisir</span><b>${fcfa(montant)}</b>
      <button type="button" class="btn btn-second btn-petit" data-copier-montant="${Number(montant) || 0}">Copier le montant</button></div>`;
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-copier-montant]');
    if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copierMontant); toast('Montant copié : ' + b.dataset.copierMontant); }
    catch { toast('Copie impossible : saisissez ' + b.dataset.copierMontant); }
  });

  // Lien de paiement propre au produit (campagne) ou au devis : bouton en tête du bloc de paiement
  // Lien fixe s'il correspond au montant (1 pièce), sinon lien « montant au choix » où le client saisit le montant
  function blocPaiement(o) {
    if (o.enVerification) return blocPaiementBase(o);
    // Article ou groupage d'un vendeur indépendant : le client paie directement le vendeur
    if (o.marchand) {
      etat.detailsPaiement = o.details || '';
      setTimeout(() => brancherPaiement({ commandeId: o.commandeId, demandeId: o.demandeId, apres: o.apres }), 0);
      return marchands.blocPaiementMarchand(o.marchand, o.montant, texteWaPaiement(o.montant)) + `<div class="paiement" id="bloc-paiement">
        <h2>Déjà payé ?</h2>
        <p class="aide" style="margin-top:0">Envoyez la référence reçue par SMS : nous vérifions votre paiement et vous recevez votre reçu.</p>
        <form id="form-paiement">
          <label for="op">Payé avec</label>
          <select id="op" required><option value="tmoney">T-Money</option><option value="flooz">Flooz (Moov Money)</option><option value="monniz">Lien de paiement Import Public</option></select>
          <label for="ref">Référence de la transaction</label>
          <input id="ref" required minlength="4" autocomplete="off">
          <label for="num">Numéro qui a payé</label>
          <input id="num" type="tel" inputmode="tel" value="${esc(etat.profil && etat.profil.telephone || '')}">
          <button class="btn btn-large" style="margin-top:14px">J'ai payé, envoyer la référence</button>
        </form></div>`;
    }
    const g = etat.groupeur || {};
    if (g.paiement_en_ligne) return blocPaiementBase(o);
    // Lien de paiement fixe : une pièce d'une campagne, ou devis avec son propre lien
    // sinon le lien général (montant libre) : le client saisit lui-même le montant affiché
    const fixe = o.lienPaiement && (o.quantite || 1) === 1 ? o.lienPaiement : null;
    const lien = fixe || (g.lien_paiement_general || '').trim() || null;
    if (lien) {
      return `<div class="paiement-lien">
          ${fixe ? '' : blocMontantASaisir(o.montant)}
          <a class="btn btn-large btn-ok" href="${esc(lien)}" target="_blank" rel="noopener">📱 Payer ${fcfa(o.montant)} par Mobile Money</a>
          <p class="aide">La page de paiement s'ouvre dans un nouvel onglet.${fixe ? '' : ` Saisissez exactement <b>${fcfa(o.montant)}</b> et, si possible, le même nom que sur votre compte.`} Une fois payé, revenez ici et envoyez-nous la référence de la transaction ci-dessous pour que nous validions votre commande.</p>
        </div>${blocPaiementBase(o)}`;
    }
    // Plusieurs pièces ou sur mesure : paiement accompagné sur WhatsApp
    const numeros = [g.numero_marchand_tmoney, g.numero_marchand_flooz].filter(Boolean);
    if (!numeros.length && g.whatsapp) {
      etat.detailsPaiement = o.details || '';
      return `<div class="paiement"><h2>Payer ${fcfa(o.montant)}</h2>
        <p style="margin-top:6px">Écrivez-nous sur WhatsApp : nous vous accompagnons pour le paiement par Mobile Money. Votre message est déjà prêt, avec votre commande et votre référence client.</p>
        <a class="btn btn-wa btn-large" target="_blank" rel="noopener" href="${waLien(g.whatsapp, texteWaPaiement(o.montant))}">Payer via WhatsApp</a>
        <p class="aide">Dès que votre paiement est reçu, nous le validons et vous recevez votre reçu ici.</p></div>`;
    }
    return blocPaiementBase(o);
  }

  function blocPaiementBase({ commandeId, demandeId, montant, enVerification, enLigne, apres, details }) {
    etat.detailsPaiement = details || '';
    if (enVerification) {
      return `<div class="alerte alerte-alerte"><b>Paiement en cours de vérification.</b><br>
        Référence ${esc(enVerification.reference_externe)} · ${esc(lib(enVerification.operateur))}. Nous validons sous 24 h maximum.</div>`;
    }
    const g = etat.groupeur || {};
    if (g.paiement_en_ligne) return blocPaiementEnLigne({ commandeId, demandeId, montant, enLigne, apres });
    const numeros = [['tmoney', g.numero_marchand_tmoney], ['flooz', g.numero_marchand_flooz]].filter(([, n]) => n);
    if (!numeros.length) {
      // Paiement par lien (Monniz…) : le bouton « Payer en ligne » est affiché au-dessus ; ici, le client nous envoie sa référence
      setTimeout(() => brancherPaiement({ commandeId, demandeId, apres }), 0);
      return `<div class="paiement" id="bloc-paiement">
        <h2>Déjà payé ?</h2>
        <p class="aide" style="margin-top:0">Envoyez-nous la référence reçue par SMS ou sur la page de paiement : nous validons votre commande et vous recevez votre reçu.</p>
        <form id="form-paiement">
          <label for="op">Payé avec</label>
          <select id="op" required><option value="monniz">Lien de paiement Import Public</option><option value="flooz">Flooz (Moov Money)</option><option value="tmoney">T-Money</option></select>
          <label for="ref">Référence de la transaction</label>
          <input id="ref" required minlength="4" autocomplete="off" placeholder="Ex. : MP251116.1234.A56789">
          <label for="num">Numéro qui a payé</label>
          <input id="num" type="tel" inputmode="tel" placeholder="90 00 00 00" value="${esc(etat.profil && etat.profil.telephone || '')}">
          <button class="btn btn-large" style="margin-top:14px">J'ai payé, envoyer la référence</button>
        </form>${aideWaPaiement(montant)}</div>`;
    }
    setTimeout(() => brancherPaiement({ commandeId, demandeId, apres }), 0);
    return `<div class="paiement" id="bloc-paiement">
      <h2>Payer ${fcfa(montant)}</h2>
      <ol class="etapes-paiement">
        <li>Envoyez exactement <b>${fcfa(montant)}</b> au numéro marchand${g.nom_marchand ? ` <b>${esc(g.nom_marchand)}</b>` : ''} :</li>
      </ol>
      ${numeros.map(([op, n]) => `<div class="numero-marchand"><span>${esc(lib(op))}</span><b>${esc(n)}</b>
        <button type="button" class="btn btn-second btn-petit" data-copier="${esc(n)}">Copier</button></div>`).join('')}
      <ol class="etapes-paiement" start="2"><li>Recopiez ci-dessous la référence du SMS de confirmation.</li></ol>
      <form id="form-paiement">
        <label for="op">Opérateur utilisé</label>
        <select id="op" required>${numeros.map(([op]) => `<option value="${op}">${esc(lib(op))}</option>`).join('')}</select>
        <label for="ref">Référence de la transaction</label>
        <input id="ref" required minlength="4" autocomplete="off" placeholder="Ex. : CI251031.1234.A56789">
        <label for="num">Numéro qui a payé</label>
        <input id="num" type="tel" inputmode="tel" placeholder="90 00 00 00" value="${esc(etat.profil && etat.profil.telephone || '')}">
        <button class="btn btn-large" style="margin-top:14px">J'ai payé, envoyer la référence</button>
      </form>${aideWaPaiement(montant)}</div>`;
  }

  // ------------------------------------------------------------------
  // Paiement en ligne (PayGate) : le client reçoit la demande sur son téléphone,
  // nous vérifions nous-mêmes auprès de PayGate, puis le reçu apparaît dans « Mes documents ».
  // ------------------------------------------------------------------
  function devinerReseau(tel) {
    const n = String(tel || '').replace(/\D/g, '').replace(/^228/, '');
    const p = n.slice(0, 2);
    if (['90', '91', '92', '93', '70', '71', '72', '73'].includes(p)) return 'TMONEY';
    if (['96', '97', '98', '99', '79', '78', '77', '76'].includes(p)) return 'FLOOZ';
    return '';
  }

  async function appelPaygate(corps) {
    const { data, error } = await sb.functions.invoke('paygate', { body: corps });
    if (error) {
      let m = '';
      try { m = (await error.context.json()).message; } catch { m = ''; }
      return { ok: false, message: m || 'Connexion impossible. Vérifiez votre réseau et réessayez.' };
    }
    return data || { ok: false, message: 'Réponse vide' };
  }

  function blocPaiementEnLigne({ commandeId, demandeId, montant, enLigne, apres }) {
    const g = etat.groupeur || {};
    const tel = String(etat.profil && etat.profil.telephone || '').replace(/^\+?228/, '').replace(/\D/g, '');
    const reseau = devinerReseau(tel) || 'TMONEY';
    const numeros = [['tmoney', g.numero_marchand_tmoney], ['flooz', g.numero_marchand_flooz]].filter(([, n]) => n);
    setTimeout(() => brancherPaiementEnLigne({ commandeId, demandeId, montant, enLigne, apres }), 0);
    const attente = `<div class="pg-attente" id="pg-attente" ${enLigne ? '' : 'hidden'}>
        <div class="pg-tel">${window.ICO.telephone || ''}</div>
        <h3>Validez le paiement sur votre téléphone</h3>
        <p>Une demande de <b>${fcfa(montant)}</b> vient d'être envoyée sur votre numéro.
          Composez votre code secret T-Money ou Flooz pour confirmer. Gardez cette page ouverte : la confirmation s'affiche ici.</p>
        <p class="pg-etat" id="pg-etat"><span class="pg-point"></span>En attente de votre confirmation…</p>
        <div class="boutons"><button type="button" class="btn btn-second" id="pg-verifier">Vérifier maintenant</button>
          <button type="button" class="btn btn-lien" id="pg-recommencer">Recommencer</button></div>
      </div>`;
    return `<div class="paiement" id="bloc-paiement-ligne">
      <h2>Payer ${fcfa(montant)}</h2>
      <form id="form-pg" ${enLigne ? 'hidden' : ''}>
        <p class="aide" style="margin-top:0">Paiement sécurisé par Mobile Money. Vous recevez la demande sur votre téléphone et vous la validez avec votre code secret. Votre reçu est généré automatiquement.</p>
        <div class="pg-reseaux" role="radiogroup" aria-label="Réseau">
          <label class="pg-reseau"><input type="radio" name="pg-reseau" value="TMONEY" ${reseau === 'TMONEY' ? 'checked' : ''}><span>T-Money</span></label>
          <label class="pg-reseau"><input type="radio" name="pg-reseau" value="FLOOZ" ${reseau === 'FLOOZ' ? 'checked' : ''}><span>Flooz</span></label>
        </div>
        <label for="pg-num">Numéro Mobile Money qui va payer</label>
        <div class="pg-numero"><span>+228</span><input id="pg-num" type="tel" inputmode="numeric" maxlength="11" required placeholder="90 00 00 00" value="${esc(tel)}"></div>
        <button class="btn btn-large btn-ok" style="margin-top:14px">Payer ${fcfa(montant)}</button>
      </form>
      ${attente}
      ${numeros.length ? `<details class="pg-manuel"><summary>Vous préférez payer au numéro marchand ?</summary>
        ${blocPaiementManuel({ commandeId, demandeId, montant, numeros, apres })}</details>` : ''}
      ${aideWaPaiement(montant)}
    </div>`;
  }

  function brancherPaiementEnLigne({ commandeId, demandeId, montant, enLigne, apres }) {
    const bloc = document.getElementById('bloc-paiement-ligne');
    if (!bloc) return;
    const form = document.getElementById('form-pg');
    const attente = document.getElementById('pg-attente');
    const etatTxt = document.getElementById('pg-etat');
    const num = document.getElementById('pg-num');
    let paiementId = enLigne ? enLigne.id : null;
    let minuteur = null;
    let essais = 0;

    num.addEventListener('input', () => {
      const r = devinerReseau(num.value);
      if (r) { const radio = bloc.querySelector(`input[name=pg-reseau][value=${r}]`); if (radio) radio.checked = true; }
    });

    const arreter = () => { if (minuteur) { clearTimeout(minuteur); minuteur = null; } };
    const surConfirme = () => {
      arreter();
      etatTxt.innerHTML = `${window.ICO.coche || ''}Paiement reçu, merci ! Votre reçu est disponible dans « Mes documents ».`;
      etatTxt.classList.add('ok');
      toast('Paiement confirmé. Votre reçu est prêt.');
      setTimeout(apres, 1500);
    };
    const verifier = async (manuel) => {
      if (!paiementId || !document.body.contains(bloc)) { arreter(); return; }
      const r = await appelPaygate({ action: 'verifier', paiement: paiementId });
      if (r.ok && r.etat === 'confirme') return surConfirme();
      if (r.ok && r.etat === 'echoue') {
        arreter();
        toast('Le paiement a expiré ou a été annulé. Vous pouvez recommencer.', 'ko');
        paiementId = null; attente.hidden = true; form.hidden = false;
        return;
      }
      if (manuel) toast(r.ok ? 'Pas encore confirmé. Validez la demande sur votre téléphone.' : r.message, r.ok ? '' : 'ko');
      essais++;
      if (essais < 36) minuteur = setTimeout(() => verifier(false), 5000);
      else etatTxt.innerHTML = '<span class="pg-point"></span>Toujours en attente. Si vous avez validé, la confirmation arrivera dans quelques minutes : nous vérifions automatiquement.';
    };
    window.addEventListener('hashchange', arreter, { once: true });

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const chiffres = num.value.replace(/\D/g, '').replace(/^228/, '');
      if (chiffres.length !== 8) { toast('Entrez un numéro togolais à 8 chiffres.', 'ko'); return; }
      const reseau = (bloc.querySelector('input[name=pg-reseau]:checked') || {}).value;
      occupe(form.querySelector('button'), async () => {
        const r = await appelPaygate({ action: 'payer', commande: commandeId || null, demande: demandeId || null, numero: chiffres, reseau });
        if (!r.ok) { toast(r.message || 'Le paiement n\'a pas pu être lancé.', 'ko'); return; }
        paiementId = r.paiement; essais = 0;
        form.hidden = true; attente.hidden = false;
        etatTxt.classList.remove('ok');
        etatTxt.innerHTML = '<span class="pg-point"></span>En attente de votre confirmation…';
        minuteur = setTimeout(() => verifier(false), 6000);
      });
    });
    document.getElementById('pg-verifier').addEventListener('click', (ev) => occupe(ev.currentTarget, () => { arreter(); return verifier(true); }));
    document.getElementById('pg-recommencer').addEventListener('click', () => {
      arreter(); paiementId = null; attente.hidden = true; form.hidden = false;
    });
    if (paiementId) minuteur = setTimeout(() => verifier(false), 1000);
    brancherPaiement({ commandeId, demandeId, apres });
  }

  function blocPaiementManuel({ montant, numeros }) {
    const g = etat.groupeur || {};
    return `<div id="bloc-paiement">
      <ol class="etapes-paiement">
        <li>Envoyez exactement <b>${fcfa(montant)}</b> au numéro marchand${g.nom_marchand ? ` <b>${esc(g.nom_marchand)}</b>` : ''} :</li>
      </ol>
      ${numeros.map(([op, n]) => `<div class="numero-marchand"><span>${esc(lib(op))}</span><b>${esc(n)}</b>
        <button type="button" class="btn btn-second btn-petit" data-copier="${esc(n)}">Copier</button></div>`).join('')}
      <ol class="etapes-paiement" start="2"><li>Recopiez ci-dessous la référence du SMS de confirmation.</li></ol>
      <form id="form-paiement">
        <label for="op">Opérateur utilisé</label>
        <select id="op" required>${numeros.map(([op]) => `<option value="${op}">${esc(lib(op))}</option>`).join('')}</select>
        <label for="ref">Référence de la transaction</label>
        <input id="ref" required minlength="4" autocomplete="off" placeholder="Ex. : CI251031.1234.A56789">
        <label for="num">Numéro qui a payé</label>
        <input id="num" type="tel" inputmode="tel" placeholder="90 00 00 00" value="${esc(etat.profil && etat.profil.telephone || '')}">
        <button class="btn btn-large" style="margin-top:14px">J'ai payé, envoyer la référence</button>
      </form></div>`;
  }

  function brancherPaiement({ commandeId, demandeId, apres }) {
    const bloc = document.getElementById('bloc-paiement');
    if (!bloc) return;
    bloc.querySelectorAll('[data-copier]').forEach((b) => b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.dataset.copier.replace(/\s/g, '')); toast('Numéro copié'); }
      catch { toast('Copie impossible, notez le numéro'); }
    }));
    document.getElementById('form-paiement').addEventListener('submit', (ev) => {
      ev.preventDefault();
      occupe(ev.target.querySelector('button[type=submit],button:not([type])'), async () => {
        const { error } = await sb.rpc('declarer_paiement', {
          p_commande: commandeId || null, p_demande: demandeId || null,
          p_operateur: document.getElementById('op').value,
          p_reference: document.getElementById('ref').value,
          p_numero: normTel(document.getElementById('num').value, etat.profil && etat.profil.pays) || null
        });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast('Merci ! Nous vérifions votre paiement.');
        apres();
      });
    });
  }

  // ------------------------------------------------------------------
  // Une commande sur campagne : paiement + suivi
  // ------------------------------------------------------------------
  // Encadré « Vendu par … » ajouté en haut de la page dès qu'elle est affichée
  function insererVendeur(groupeurId) {
    marchands.blocVendeur(groupeurId).then((h) => {
      if (!h) return;
      let essais = 0;
      const t = setInterval(() => {
        const z = vue.querySelector('.colonne');
        if (z && !vue.querySelector('.vendu-par')) { z.insertAdjacentHTML('afterbegin', h); clearInterval(t); }
        if (++essais > 40) clearInterval(t);
      }, 50);
    });
  }

  async function vueCommande(id) {
    if (!exigerCompte()) return;
    const { data: o, error } = await sb.from('commandes')
      .select('*, campagnes(*)').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!o) { vue.innerHTML = '<div class="carte vide">Commande introuvable.</div>'; return; }
    const c = o.campagnes;
    const mch = await marchands.marchandDe(c && c.groupeur_id);
    const [{ data: paiements }, { data: historique }, colisHtml, points, docsHtml] = await Promise.all([
      sb.from('paiements').select('*').eq('commande_id', id).order('created_at', { ascending: false }),
      sb.from('statuts_expedition').select('statut,created_at').eq('campagne_id', c.id).order('created_at'),
      blocColis({ col: 'commande_id', val: id }),
      chargerPoints(),
      blocDocuments('commande_id', id)
    ]);
    const manuels = (paiements || []).filter((p) => p.agregateur !== 'paygate');
    const enVerif = manuels.find((p) => p.statut === 'initie');
    const rejete = manuels.find((p) => p.statut === 'echoue');
    const enLigne = (paiements || []).find((p) => p.agregateur === 'paygate' && p.statut === 'initie');
    const aConfirmer = o.confirmation === 'en_attente_client' && o.statut === 'en_attente_paiement';
    const point = points.find((p) => p.id === o.point_id);

    let corps = '';
    if (aConfirmer) {
      corps = `<h2>Commande préparée pour vous</h2>
        <p>Un Ambassadeur Commercial d'Import Public a préparé cette commande avec vous le ${date(o.created_at, true)}.
        Vérifiez le produit, la quantité et le montant ci-dessus.</p>
        <p class="aide">Rien n'est payé tant que vous ne confirmez pas. Vous paierez ensuite vous-même par Mobile Money, depuis votre commande.
        Ne remettez jamais d'argent à un ambassadeur.</p>
        <div class="boutons"><button class="btn btn-ok" id="confirmer-cmd">${window.ICO.coche}Je confirme cette commande</button>
          <button class="btn btn-ko" id="refuser-cmd">Ce n'est pas ma commande</button></div>`;
    } else if (o.statut === 'en_attente_paiement') {
      corps = (rejete && !enVerif ? `<div class="alerte alerte-ko">Le paiement avec la référence ${esc(rejete.reference_externe)} n'a pas été retrouvé. Vérifiez la référence ou contactez-nous.</div>` : '')
        + blocPaiement({ commandeId: o.id, montant: o.montant_total, enVerification: enVerif, enLigne, apres: router, details: detailsArticle(c && c.titre, o.quantite, o.variante), lienPaiement: c && c.lien_paiement, quantite: o.quantite, marchand: mch });
    } else if (o.statut === 'a_rembourser') {
      corps = `<div class="alerte alerte-ko">La campagne n'a pas atteint son quota. Vous allez être remboursé de ${fcfa(o.montant_total)}.</div>`;
    } else if (o.statut === 'remboursee') {
      corps = `<div class="alerte alerte-info">Vous avez été remboursé de ${fcfa(o.montant_total)}.</div>`;
    } else if (o.statut === 'annulee') {
      corps = `<div class="alerte alerte-info">Cette commande a été annulée.</div>`;
    }

    // Commande non payée : le client peut la modifier ou l'annuler (tant qu'aucun paiement n'est en vérification)
    const modifiable = o.statut === 'en_attente_paiement' && !enVerif && !aConfirmer;
    const campagneOuverte = c.statut === 'ouverte' && new Date(c.date_cloture) > new Date();
    const actions = modifiable ? `<div class="carte">
        <h2>Modifier ma commande</h2>
        <p class="discret">Possible tant que vous n'avez pas payé.</p>
        ${campagneOuverte ? `<label for="qte-mod">Quantité</label>
        <div class="quantite"><button type="button" data-d="-1" aria-label="Moins">−</button>
          <input id="qte-mod" type="number" inputmode="numeric" min="1" value="${o.quantite}"><button type="button" data-d="1" aria-label="Plus">+</button></div>
        <div class="total"><span>Nouveau total</span><b id="total-mod">${fcfa(o.montant_total)}</b></div>` : ''}
        <div class="boutons">
          ${campagneOuverte ? `<button class="btn" id="enregistrer-qte">Enregistrer la quantité</button>` : ''}
          <button class="btn btn-ko" id="annuler-commande">Annuler la commande</button>
        </div>
        <div id="confirmer-annulation"></div>
      </div>` : '';

    // Colis arrivé à Lomé : remise en point de retrait avec code, sinon le client confirme lui-même
    const peutConfirmer = !colisHtml && o.statut === 'payee' && ['arrivee', 'terminee'].includes(c.statut);
    const reception = peutConfirmer ? `<div class="carte carte-reception">
        <h2>Votre colis est arrivé à Lomé</h2>
        <p>Une fois le colis en main, confirmez la réception pour clôturer votre commande.</p>
        <button class="btn btn-large btn-ok" id="confirmer-reception">${window.ICO.coche}J'ai reçu mon colis</button>
      </div>` : o.statut === 'livree' ? `<div class="alerte alerte-ok">${o.recu_le ? 'Réception confirmée le ' + date(o.recu_le, true) + '.' : 'Commande livrée.'} Merci pour votre confiance&nbsp;!</div>` : '';

    // Après paiement : plus de modification en ligne, mais contact direct
    const g = etat.groupeur || {};
    const aide = ['payee', 'livree', 'a_rembourser'].includes(o.statut) && g.whatsapp
      ? `<p class="aide-commande">Un souci avec cette commande ? <a target="_blank" rel="noopener" href="${waLien(g.whatsapp, 'Bonjour Import Public, au sujet de ma commande « ' + c.titre + ' » (' + o.quantite + ' unité(s)) : ')}">Écrivez-nous sur WhatsApp</a>.</p>` : '';

    const suivi = ['payee', 'livree'].includes(o.statut);
    const detail = suivi ? await suiviDetaille(o, c, paiements, historique) : '';
    memo.ecrire('ip_vu_' + o.id, Date.now());
    vue.innerHTML = `
      <a class="retour" href="#/colis">← Mes colis</a>
      <div class="deux-colonnes"><div class="colonne">
      <div class="carte">
        <div style="display:flex;justify-content:space-between;gap:10px"><h1>${esc(c.titre)}</h1>${badge(aConfirmer ? 'a_confirmer' : o.statut)}</div>
        <dl class="cle-valeur">
          ${txtVariante(o.variante) ? `<dt>Variante</dt><dd>${esc(txtVariante(o.variante))}</dd>` : ''}
          <dt>Quantité</dt><dd>${o.quantite}</dd>
          <dt>Montant</dt><dd>${fcfa(o.montant_total)}</dd>
          <dt>Commandé le</dt><dd>${date(o.created_at, true)}</dd>
          <dt>Transport</dt><dd>${esc(lib(c.mode_transport))}</dd>
          ${point ? `<dt>Retrait</dt><dd>${esc(point.nom)}</dd>` : ''}
        </dl>
        ${c.statut === 'ouverte' ? `<div style="margin-top:12px">${window.IA.delaiCampagne(c)}</div>` : ''}
      </div>
      ${colisHtml || reception}
      ${docsHtml || ''}
      ${corps ? `<div class="carte">${corps}</div>` : ''}
      ${actions}
      ${aide}
      </div><div class="colonne">
      <div class="carte"><h2>Suivi du colis</h2>
        ${suivi ? detail : '<p class="discret">Le suivi démarre dès que votre paiement est validé.</p>'}
      </div></div></div>`;

    if (modifiable) {
      const champ = document.getElementById('qte-mod');
      if (champ) {
        const maj = () => { document.getElementById('total-mod').textContent = fcfa(Math.max(1, parseInt(champ.value, 10) || 1) * c.prix_unitaire); };
        vue.querySelectorAll('.quantite button').forEach((b) => b.addEventListener('click', () => {
          champ.value = Math.max(1, (parseInt(champ.value, 10) || 1) + Number(b.dataset.d)); maj();
        }));
        champ.addEventListener('input', maj);
        document.getElementById('enregistrer-qte').addEventListener('click', (ev) => occupe(ev.currentTarget, async () => {
          const { error } = await sb.rpc('modifier_commande', { p_commande: o.id, p_quantite: Math.max(1, parseInt(champ.value, 10) || 1) });
          if (error) { toast(msgErreur(error), 'ko'); return; }
          toast('Commande modifiée'); router();
        }));
      }
      // Annulation en deux temps (pas de boîte de dialogue du navigateur)
      document.getElementById('annuler-commande').addEventListener('click', () => {
        document.getElementById('confirmer-annulation').innerHTML = `<div class="alerte alerte-ko">Annuler définitivement cette commande ?
          <div class="boutons"><button class="btn btn-ko btn-petit" id="oui-annuler">Oui, annuler</button>
          <button class="btn btn-second btn-petit" id="non-annuler">Non, garder</button></div></div>`;
        document.getElementById('non-annuler').addEventListener('click', () => { document.getElementById('confirmer-annulation').innerHTML = ''; });
        document.getElementById('oui-annuler').addEventListener('click', (ev) => occupe(ev.currentTarget, async () => {
          const { error } = await sb.rpc('annuler_commande', { p_commande: o.id });
          if (error) { toast(msgErreur(error), 'ko'); return; }
          toast('Commande annulée'); router();
        }));
      });
    }
    const bRec = document.getElementById('confirmer-reception');
    if (bRec) bRec.addEventListener('click', (ev) => occupe(ev.currentTarget, async () => {
      const { error } = await sb.rpc('confirmer_reception', { p_commande: o.id, p_demande: null });
      if (error) { toast(msgErreur(error), 'ko'); return; }
      toast('Merci ! Réception confirmée.'); router();
    }));
    const repondre = (accepte) => (ev) => occupe(ev.currentTarget, async () => {
      const { error } = await sb.rpc('confirmer_commande_assistee', { p_commande: o.id, p_accepte: accepte });
      if (error) { toast(msgErreur(error), 'ko'); return; }
      toast(accepte ? 'Commande confirmée. Vous pouvez payer.' : 'Commande refusée et annulée.'); router();
    });
    const bC = document.getElementById('confirmer-cmd'); if (bC) bC.addEventListener('click', repondre(true));
    const bR = document.getElementById('refuser-cmd'); if (bR) bR.addEventListener('click', repondre(false));
  }

  // ------------------------------------------------------------------
  // Demande sur mesure
  // ------------------------------------------------------------------
  function vueSurMesure() {
    vue.innerHTML = `
      <section class="intro">
        <h1>Commande sur mesure</h1>
        <p>Décrivez le produit que vous voulez. Nous le trouvons en Chine et vous envoyons un prix, transport jusqu'à Lomé inclus.</p>
      </section>
      <div class="deux-colonnes"><div class="colonne">
      ${etat.session ? '' : `<div class="alerte alerte-info">Vous devrez vous connecter pour envoyer la demande, afin de recevoir le devis et suivre votre colis.</div>`}
      <form class="carte" id="form-demande">
        <label for="desc">Quel produit cherchez-vous ? <small class="discret">(seul champ obligatoire)</small></label>
        <textarea id="desc" required minlength="2" maxlength="2000" placeholder="Le nom du produit suffit. Ex. : casque Bluetooth noir, micro DJI, perruque…"></textarea>
        <div class="aide">Écrivez simplement ce que vous voulez : on en discute ensuite dans votre messagerie, et nous vous proposons des photos.</div>
        <label for="photo">Photo du produit <small class="discret">(facultatif)</small></label>
        <input id="photo" type="file" accept="image/*">
        <div class="aide">Une capture d'écran suffit. La photo est réduite avant l'envoi.</div>
        <img id="apercu" class="photo-apercu" alt="" hidden>
        <label for="lien">Lien du produit <small class="discret">(facultatif)</small></label>
        <input id="lien" type="text" inputmode="url" autocomplete="off" placeholder="Si vous l'avez : Alibaba, Temu, AliExpress, TikTok…">
        <div class="aide">Pas de lien ? Aucun problème : une photo ou une bonne description suffit, nous trouvons le produit.</div>
        <div class="rangee">
          <div><label for="qte-d">Quantité</label><input id="qte-d" type="number" inputmode="numeric" min="1" value="1" required></div>
          <div><label for="budget">Budget (F CFA) <small class="discret">(facultatif)</small></label><input id="budget" type="number" inputmode="numeric" min="0" placeholder="Optionnel"></div>
        </div>
        <label for="transport">Transport souhaité <small class="discret">(facultatif)</small></label>
        <select id="transport"><option value="">Pas de préférence</option><option value="aerien">Aérien (≈ 3 semaines, plus cher)</option>
          <option value="maritime">Maritime (30 à 45 jours, moins cher)</option></select>
        <button class="btn btn-large" style="margin-top:16px">Envoyer ma demande</button>
      </form>
      </div><div class="colonne colonne-collante">
        <div class="carte"><h2>Comment ça marche</h2>
          <ol class="etapes-paiement">
            <li><b>Vous décrivez le produit</b>, avec une photo ou un lien.</li>
            <li><b>Nous trouvons le fournisseur</b> et vous envoyons un prix, transport jusqu'à Lomé inclus, en général sous 48 h. Les frais de douane et de livraison vous sont communiqués à l'arrivée.</li>
            <li><b>Vous acceptez et payez</b> par T-Money ou Flooz.</li>
            <li><b>Vous suivez votre colis</b> ici, jusqu'au retrait.</li>
          </ol></div>
      </div></div>`;

    const photo = document.getElementById('photo');
    photo.addEventListener('change', () => {
      const f = photo.files[0];
      const img = document.getElementById('apercu');
      if (f) { img.src = URL.createObjectURL(f); img.hidden = false; } else img.hidden = true;
    });

    document.getElementById('form-demande').addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (!exigerCompte()) return;
      occupe(ev.target.querySelector('button'), async () => {
        const uid = etat.session.user.id;
        let photo_path = null;
        if (photo.files[0]) {
          const blob = await compresserImage(photo.files[0]);
          photo_path = `${uid}/${Date.now()}.jpg`;
          const up = await sb.storage.from('demandes').upload(photo_path, blob, { contentType: 'image/jpeg' });
          if (up.error) { toast(msgErreur(up.error), 'ko'); return; }
        }
        const budget = document.getElementById('budget').value;
        const { data, error } = await sb.from('demandes').insert({
          client_id: uid,
          description: document.getElementById('desc').value.trim(),
          lien: normLien(document.getElementById('lien').value),
          quantite: Math.max(1, parseInt(document.getElementById('qte-d').value, 10) || 1),
          budget: budget ? parseInt(budget, 10) : null,
          mode_transport: document.getElementById('transport').value || null,
          photo_path
        }).select('id').single();
        if (error) { toast(msgErreur(error), 'ko'); return; }
        attribuerSource({ demande: data.id });
        toast('Demande envoyée ! On continue dans votre messagerie.');
        location.hash = '#/messages';
      });
    });
  }

  // Lien facultatif : on accepte « temu.com/… » ou tout texte collé ; on ajoute https:// si besoin
  function normLien(v) {
    const t = (v || '').trim();
    if (!t) return null;
    if (/^https?:\/\//i.test(t)) return t.slice(0, 1000);
    if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t)) return 'https://' + t.slice(0, 990);
    return t.slice(0, 1000);
  }

  async function vueDemande(id) {
    if (!exigerCompte()) return;
    const { data: d, error } = await sb.from('demandes').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!d) { vue.innerHTML = '<div class="carte vide">Demande introuvable.</div>'; return; }
    const mch = await marchands.marchandDe(d.groupeur_id);
    const [{ data: historique }, { data: paiements }, photoUrl, colisHtml, docsHtml] = await Promise.all([
      sb.from('historique_demandes').select('statut,created_at').eq('demande_id', id).order('created_at'),
      sb.from('paiements').select('*').eq('demande_id', id).order('created_at', { ascending: false }),
      d.photo_path ? sb.storage.from('demandes').createSignedUrl(d.photo_path, 3600).then((r) => r.data && r.data.signedUrl) : null,
      blocColis({ col: 'demande_id', val: id }),
      blocDocuments('demande_id', id)
    ]);
    const manuels = (paiements || []).filter((p) => p.agregateur !== 'paygate');
    const enVerif = manuels.find((p) => p.statut === 'initie');
    const rejete = manuels.find((p) => p.statut === 'echoue');
    const enLigne = (paiements || []).find((p) => p.agregateur === 'paygate' && p.statut === 'initie');
    const suiviD = await suiviDemandeDetaille(d, historique);
    memo.ecrire('ip_vu_d_' + d.id, Date.now());
    const local = !!d.offre_id;
    const art = local ? (await sb.from('offres').select('id,titre,image_url,delai_heures,statut').eq('id', d.offre_id).maybeSingle()).data : null;

    let action = '';
    if (d.statut === 'nouvelle') {
      action = local ? `<div class="alerte alerte-info">Nous vérifions la disponibilité auprès de notre fournisseur à Lomé. Vous recevrez le prix final ici, en général dans la journée.</div>`
        : `<div class="alerte alerte-info">Nous étudions votre demande. Vous recevrez un prix ici, en général sous 48 h.</div>
        <a class="btn btn-second" href="#/messages">${window.ICO.bulle}Ajouter une précision</a>`;
    } else if (d.statut === 'devis_envoye') {
      action = `<h2>Notre proposition</h2>
        <div class="total" style="border:0;margin:0"><span>Prix total ${d.type_prix === 'TTC' ? 'tout compris' : 'hors taxes'}</span><b>${fcfa(d.montant_devis)}</b></div>
        <p class="aide" style="margin:4px 0 0">${local ? `Article disponible à Lomé, prêt sous ${delaiTexte((art && art.delai_heures) || 48)} après paiement. Seule la livraison à domicile, si vous la choisissez, est en plus.` : d.type_prix === 'TTC' ? 'Transport et douane inclus. Seule la livraison à domicile, si vous la choisissez, est en plus.' : 'Frais de douane et de livraison communiqués à l\'arrivée du colis à Lomé.'}</p>
        ${d.note_devis ? `<p style="white-space:pre-line">${esc(d.note_devis)}</p>` : ''}
        <div class="boutons"><button class="btn btn-ok" id="accepter">Accepter et payer</button><button class="btn btn-ko" id="refuser">Refuser</button></div>
        <p class="aide-commande">Une question avant d'accepter ? <a href="#/messages">Écrivez-nous</a>.</p>`;
    } else if (d.statut === 'acceptee') {
      action = (rejete && !enVerif ? `<div class="alerte alerte-ko">Le paiement avec la référence ${esc(rejete.reference_externe)} n'a pas été retrouvé.</div>` : '')
        + blocPaiement({ demandeId: d.id, montant: d.montant_devis, enVerification: enVerif, enLigne, apres: router, details: detailsArticle(d.description, d.quantite), lienPaiement: d.lien_paiement, marchand: mch });
    } else if (d.statut === 'arrivee' && colisHtml) {
      action = '';
    } else if (d.statut === 'arrivee') {
      action = `<h2>${local ? 'Votre article est prêt' : 'Votre colis est arrivé à Lomé'}</h2><p>Une fois le colis en main, confirmez la réception.</p>
        <button class="btn btn-large btn-ok" id="confirmer-reception">${window.ICO.coche}J'ai reçu mon colis</button>`;
    } else if (d.statut === 'livree') {
      action = `<div class="alerte alerte-ok">${d.recu_le ? 'Réception confirmée le ' + date(d.recu_le, true) + '.' : 'Commande livrée.'} Merci pour votre confiance&nbsp;!</div>`;
    } else if (d.statut === 'refusee') {
      action = local ? `<div class="alerte alerte-info">Vous avez refusé ce devis. <a href="#/disponible">Voir les autres articles disponibles</a></div>`
        : `<div class="alerte alerte-info">Vous avez refusé ce devis. Une autre idée ? <a href="#/sur-mesure">Nouvelle demande</a></div>`;
    } else if (d.statut === 'annulee') {
      action = `<div class="alerte alerte-info">Cette demande a été annulée.</div>`;
    }

    // Avant paiement : modifier (si pas encore chiffrée) ou annuler
    const g = etat.groupeur || {};
    const annulable = ['nouvelle', 'devis_envoye', 'acceptee'].includes(d.statut) && !enVerif;
    const gestionDemande = annulable ? `<div class="carte">
        <h2>Gérer ma demande</h2>
        ${local ? '<p class="discret">Une précision (couleur, taille, quantité) ? Écrivez-nous dans la messagerie.</p>' : d.statut === 'nouvelle' ? `<form id="form-modif-demande" hidden>
            <label for="md-desc">Description</label><textarea id="md-desc" required minlength="2" maxlength="2000">${esc(d.description)}</textarea>
            <label for="md-lien">Lien (facultatif)</label><input id="md-lien" type="text" inputmode="url" value="${esc(d.lien || '')}">
            <div class="rangee"><div><label for="md-qte">Quantité</label><input id="md-qte" type="number" min="1" value="${d.quantite}"></div>
              <div><label for="md-budget">Budget (F CFA)</label><input id="md-budget" type="number" min="0" value="${esc(d.budget || '')}"></div></div>
            <div class="boutons"><button class="btn">Enregistrer</button><button type="button" class="btn btn-second" id="md-fermer">Fermer</button></div>
          </form>` : '<p class="discret">Nous avons déjà chiffré votre demande : pour la modifier, écrivez-nous.</p>'}
        <div class="boutons" id="boutons-demande">
          ${d.statut === 'nouvelle' && !local ? '<button class="btn btn-second" id="md-ouvrir">Modifier ma demande</button>' : ''}
          <button class="btn btn-ko" id="annuler-demande">${local ? 'Annuler ma commande' : 'Annuler la demande'}</button>
        </div>
        <div id="confirmer-annulation"></div>
      </div>`
      : ['payee', 'commandee', 'entrepot_chine', 'en_transit', 'arrivee'].includes(d.statut) && g.whatsapp
        ? `<p class="aide-commande">Un souci avec cette ${local ? 'commande' : 'demande'} ? <a target="_blank" rel="noopener" href="${waLien(g.whatsapp, local ? 'Bonjour Import Public, au sujet de ma commande « ' + d.description.slice(0, 60) + ' » : ' : 'Bonjour Import Public, au sujet de ma demande sur mesure : ')}">Écrivez-nous sur WhatsApp</a>.</p>` : '';

    vue.innerHTML = `
      <a class="retour" href="#/colis">← Mes colis</a>
      <div class="deux-colonnes"><div class="colonne">
      <div class="carte">
        <div style="display:flex;justify-content:space-between;gap:10px"><h1>${local ? 'Disponible tout de suite' : 'Demande sur mesure'}</h1>${badge(d.statut)}</div>
        <p style="white-space:pre-line">${local && art ? `<a href="#/article/${art.id}">${esc(d.description)}</a>` : esc(d.description)}</p>
        ${photoUrl ? `<img class="photo-apercu" src="${esc(photoUrl)}" alt="Photo envoyée">` : art && art.image_url ? `<img class="photo-apercu" src="${esc(urlImageCampagne(art.image_url))}" alt="">` : ''}
        <dl class="cle-valeur" style="margin-top:12px">
          <dt>Quantité</dt><dd>${d.quantite}</dd>
          ${d.budget ? `<dt>Votre budget</dt><dd>${fcfa(d.budget)}</dd>` : ''}
          ${d.lien ? `<dt>Lien</dt><dd>${/^https?:\/\//i.test(d.lien) ? `<a href="${esc(d.lien)}" target="_blank" rel="noopener">Ouvrir</a>` : esc(d.lien)}</dd>` : ''}
          <dt>${local ? 'Commandé le' : 'Envoyée le'}</dt><dd>${date(d.created_at, true)}</dd>
        </dl>
      </div>
      </div><div class="colonne">
      ${colisHtml || ''}
      ${action ? `<div class="carte">${action}</div>` : ''}
      ${docsHtml || ''}
      ${gestionDemande}
      <div class="carte"><h2>Suivi</h2>${['refusee', 'annulee'].includes(d.statut) ? '<p class="discret">-</p>' : suiviD}</div>
      </div></div>`;
    brancherGestionDemande(d);
    const bRec = document.getElementById('confirmer-reception');
    if (bRec) bRec.addEventListener('click', (ev) => occupe(ev.currentTarget, async () => {
      const { error } = await sb.rpc('confirmer_reception', { p_commande: null, p_demande: d.id });
      if (error) { toast(msgErreur(error), 'ko'); return; }
      toast('Merci ! Réception confirmée.'); router();
    }));

    const rep = (accepte) => (ev) => occupe(ev.currentTarget, async () => {
      const { error } = await sb.rpc('repondre_devis', { p_demande: d.id, p_accepte: accepte });
      if (error) { toast(msgErreur(error), 'ko'); return; }
      router();
    });
    const a = document.getElementById('accepter'); if (a) a.addEventListener('click', rep(true));
    const r = document.getElementById('refuser'); if (r) r.addEventListener('click', rep(false));
  }

  function brancherGestionDemande(d) {
    const ouvrir = document.getElementById('md-ouvrir');
    const form = document.getElementById('form-modif-demande');
    if (ouvrir && form) {
      ouvrir.addEventListener('click', () => { form.hidden = false; document.getElementById('boutons-demande').hidden = true; });
      document.getElementById('md-fermer').addEventListener('click', () => { form.hidden = true; document.getElementById('boutons-demande').hidden = false; });
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        occupe(form.querySelector('button'), async () => {
          const b = document.getElementById('md-budget').value;
          const { error } = await sb.rpc('modifier_demande', {
            p_demande: d.id, p_description: document.getElementById('md-desc').value,
            p_quantite: parseInt(document.getElementById('md-qte').value, 10) || 1,
            p_budget: b ? parseInt(b, 10) : null, p_lien: normLien(document.getElementById('md-lien').value) || ''
          });
          if (error) { toast(msgErreur(error), 'ko'); return; }
          toast('Demande modifiée'); router();
        });
      });
    }
    const annuler = document.getElementById('annuler-demande');
    if (annuler) annuler.addEventListener('click', () => {
      const zone = document.getElementById('confirmer-annulation');
      zone.innerHTML = `<div class="alerte alerte-ko">Annuler définitivement cette demande ?
        <div class="boutons"><button class="btn btn-ko btn-petit" id="oui-annuler">Oui, annuler</button>
        <button class="btn btn-second btn-petit" id="non-annuler">Non, garder</button></div></div>`;
      document.getElementById('non-annuler').addEventListener('click', () => { zone.innerHTML = ''; });
      document.getElementById('oui-annuler').addEventListener('click', (ev) => occupe(ev.currentTarget, async () => {
        const { error } = await sb.rpc('annuler_demande', { p_demande: d.id });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast('Demande annulée'); router();
      }));
    });
  }

  // ------------------------------------------------------------------
  // Mes colis
  // ------------------------------------------------------------------
  async function vueColis() {
    if (!exigerCompte()) return;
    const uid = etat.session.user.id;
    const [co, de] = await Promise.all([
      sb.from('commandes').select('id,campagne_id,quantite,montant_total,statut,confirmation,variante,created_at,campagnes(titre,statut,image_url),colis(statut)')
        .eq('client_id', uid).order('created_at', { ascending: false }),
      sb.from('demandes').select('id,description,statut,montant_devis,created_at,offre_id').eq('client_id', uid).order('created_at', { ascending: false })
    ]);
    if (co.error) throw co.error;
    if (de.error) throw de.error;

    // Statut le plus parlant pour le client : à confirmer, colis au point, ou étape de la campagne une fois payé
    const colisDe = (o) => (Array.isArray(o.colis) ? o.colis[0] : o.colis);
    const statutAffiche = (o) => {
      if (o.confirmation === 'en_attente_client' && o.statut === 'en_attente_paiement') return 'a_confirmer';
      const cl = colisDe(o);
      if (o.statut === 'payee' && cl) return cl.statut;
      return o.statut === 'payee' ? o.campagnes.statut : o.statut;
    };
    const aConfirmer = co.data.filter((o) => statutAffiche(o) === 'a_confirmer').length;
    // Pastille « Mis à jour » : une étape a été cochée depuis la dernière consultation de la commande
    const campagnesSuivies = [...new Set(co.data.filter((o) => ['payee', 'livree'].includes(o.statut)).map((o) => o.campagne_id))];
    const derniere = {};
    await Promise.all(campagnesSuivies.map(async (cid) => {
      const { data } = await sb.rpc('suivi_campagne', { p_campagne: cid });
      const t = (data || []).reduce((m, x) => Math.max(m, new Date(x.fait_le).getTime()), 0);
      derniere[cid] = t;
    }));
    const misAJour = (o) => derniere[o.campagne_id] && derniere[o.campagne_id] > (memo.lire('ip_vu_' + o.id) || 0);

    const envoisHtml = await envois.blocMesColis();
    vue.innerHTML = `
      <h1>Mes colis</h1>
      ${aConfirmer ? `<div class="alerte alerte-alerte">${aConfirmer} commande${aConfirmer > 1 ? 's' : ''} préparée${aConfirmer > 1 ? 's' : ''} par un ambassadeur attend${aConfirmer > 1 ? 'ent' : ''} votre confirmation.</div>` : ''}
      <div class="deux-colonnes egales"><div class="carte"><h2>Commandes groupées</h2>
        ${co.data.length ? co.data.map((o) => `
          <a class="ligne" href="#/commande/${o.id}">
            <div class="vignette" style="background-image:url('${esc(urlImageCampagne(o.campagnes.image_url))}')"></div>
            <div style="flex:1;min-width:0"><div class="ligne-titre">${esc(o.campagnes.titre)}</div>
              <small>${o.quantite} unité(s)${txtVariante(o.variante) ? ' · ' + esc(txtVariante(o.variante)) : ''} · ${fcfa(o.montant_total)}</small></div>
            ${misAJour(o) ? '<span class="pastille-maj">Mis à jour</span>' : ''}${badge(statutAffiche(o))}</a>`).join('')
          : '<p class="discret">Aucune commande pour le moment. <a href="#/groupages">Voir les commandes groupées</a></p>'}
      </div>
      <div class="carte"><h2>Sur mesure et disponible tout de suite</h2>
        ${de.data.length ? de.data.map((d) => `
          <a class="ligne" href="#/demande/${d.id}">
            <div style="flex:1;min-width:0"><div class="ligne-titre" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${d.offre_id ? '📍 ' : ''}${esc(d.description)}</div>
              <small>${date(d.created_at)}${d.montant_devis ? ' · ' + fcfa(d.montant_devis) : ''}</small></div>
            ${badge(d.statut)}</a>`).join('')
          : '<p class="discret">Aucune demande. <a href="#/sur-mesure">Faire une demande</a></p>'}
      </div></div>${envoisHtml}`;
  }

  // ------------------------------------------------------------------
  // Messages : discussion directe avec l'équipe
  // ------------------------------------------------------------------
  async function vueMessages() {
    if (!exigerCompte()) return;
    const g = etat.groupeur || {};
    vue.innerHTML = `
      <div class="chat-entete"><div><h1>Discuter avec nous</h1>
        <p class="discret" style="margin:0">Une question sur une commande, un produit, un paiement ? L'équipe vous répond ici, en général dans la journée.</p></div>
        ${g.whatsapp ? `<a class="btn btn-second btn-petit" href="tel:${esc(g.whatsapp)}">${window.ICO.telephone}Appeler</a>` : ''}</div>
      <div id="zone-chat"></div>`;
    etat.canal = await chat.monter(document.getElementById('zone-chat'), etat.session.user.id, etat.session.user.id, {
      vide: `<p><b>Écrivez-nous</b></p><p>Envoyez un texte, une photo du produit recherché ou un document. Pas de messages vocaux : pour parler de vive voix, appelez-nous.</p>` });
    majPointMessages();
  }

  // Document (devis, reçu, avis d'annulation ou de remboursement)
  // ------------------------------------------------------------------
  async function vueDocument(id) {
    if (!exigerCompte()) return;
    const { data: doc, error } = await sb.from('documents').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!doc) { vue.innerHTML = '<div class="carte vide">Document introuvable.</div>'; return; }
    let dem = null;
    if (doc.type === 'devis' && doc.demande_id) {
      dem = (await sb.from('demandes').select('id,statut').eq('id', doc.demande_id).maybeSingle()).data;
    }
    const devisOuvert = doc.type === 'devis' && !doc.remplace && dem && dem.statut === 'devis_envoye';
    const lienObjet = doc.demande_id ? '#/demande/' + doc.demande_id : doc.commande_id ? '#/commande/' + doc.commande_id : '#/colis';
    vue.innerHTML = `
      <a class="retour" href="#/messages">← Messages</a>
      ${doc.remplace ? '<div class="alerte alerte-info" style="max-width:820px;margin:0 auto 12px">Ce devis a été remplacé par une version plus récente : voyez le dernier message de l\'équipe.</div>' : ''}
      ${window.IP_DOCS.html(doc)}
      <div class="doc-actions">
        ${devisOuvert ? `<button class="btn btn-ok btn-large" id="doc-accepter">${window.ICO.coche}Accepter et payer</button>
          <button class="btn btn-second" id="doc-refuser">Refuser</button>` : ''}
        ${doc.type === 'devis' && dem && dem.statut === 'acceptee' ? `<a class="btn btn-large" href="#/demande/${dem.id}">Payer maintenant</a>` : ''}
        <button class="btn btn-second" id="doc-imprimer">${window.ICO.telecharger}Enregistrer en PDF</button>
        <a class="btn btn-second" href="${lienObjet}">Voir ma ${doc.commande_id ? 'commande' : 'demande'}</a>
        <a class="btn btn-second" href="#/messages">${window.ICO.bulle}Poser une question</a>
      </div>`;
    document.getElementById('doc-imprimer').addEventListener('click', () => window.print());
    const rep = (accepte) => (ev) => occupe(ev.currentTarget, async () => {
      if (!accepte && !confirm('Refuser ce devis ?')) return;
      const { error: e } = await sb.rpc('repondre_devis', { p_demande: doc.demande_id, p_accepte: accepte });
      if (e) { toast(msgErreur(e), 'ko'); return; }
      location.hash = '#/demande/' + doc.demande_id;
    });
    const a = document.getElementById('doc-accepter'); if (a) a.addEventListener('click', rep(true));
    const r = document.getElementById('doc-refuser'); if (r) r.addEventListener('click', rep(false));
  }

  // Avis après retrait : note sur 5 + quelques mots
  // ------------------------------------------------------------------
  // Suivi sans compte : lien personnel envoyé sur WhatsApp par l'équipe
  // ------------------------------------------------------------------
  async function vueSuivi(token, params, morceaux) {
    const { data: s2, error } = await sb.rpc('suivi_public', { p_token: token });
    if (error) throw error;
    if (!s2) {
      vue.innerHTML = `<div class="carte vide"><p><b>Ce lien de suivi n'est plus valide.</b></p>
        <p>Demandez-nous un nouveau lien sur WhatsApp.</p></div>`;
      return;
    }
    const g = etat.groupeur || {};
    const docs = s2.documents || [];
    // Affichage d'un document (devis, reçu, bon de retrait…)
    if (morceaux[2] === 'doc') {
      const doc = docs.find((x) => x.id === morceaux[3]);
      vue.innerHTML = doc ? `<a class="retour" href="#/suivi/${esc(token)}">← Mon suivi</a>${window.IP_DOCS.html(doc)}
        <div class="doc-actions"><button class="btn btn-second" id="doc-imprimer">${window.ICO.telecharger}Enregistrer en PDF</button>
        <a class="btn btn-second" href="#/suivi/${esc(token)}">Retour au suivi</a></div>` : '<div class="carte vide">Document introuvable.</div>';
      const b = document.getElementById('doc-imprimer'); if (b) b.addEventListener('click', () => window.print());
      return;
    }
    const cl = s2.client || {};
    const wa = (texte) => g.whatsapp ? waLien(g.whatsapp, texte + '\nRéférence client : ' + (cl.reference || '')) : null;
    const colisDe = (champ, id) => (s2.colis || []).find((k) => k[champ] === id);
    const blocColis = (k) => !k ? '' : `<div class="suivi-colis ${k.statut}">
        <b>📦 Colis ${esc(k.reference)} · ${esc(lib(k.statut))}</b>
        ${k.code ? `<p>Votre colis vous attend ${k.point ? 'chez <b>' + esc(k.point) + '</b>' : ''}${k.adresse ? ', ' + esc(k.adresse) : ''}${k.horaires ? ' (' + esc(k.horaires) + ')' : ''}.</p>
          <p class="suivi-code">Code de retrait : <b>${esc(k.code)}</b></p>` : ''}
        ${k.douane > 0 && k.statut !== 'remis' ? `<p>Frais de douane à régler au retrait : <b>${fcfa(k.douane)}</b></p>` : ''}</div>`;
    const payer = (montant, lien, texte) => `<div class="suivi-payer">
        ${lien ? blocMontantASaisir(montant) : ''}
        ${lien ? `<a class="btn btn-ok" href="${esc(lien)}" target="_blank" rel="noopener">📱 Payer ${fcfa(montant)} par Mobile Money</a>` : ''}
        ${wa(texte) ? `<a class="btn btn-wa" href="${wa(texte)}" target="_blank" rel="noopener">${lien ? 'Payer avec notre aide' : 'Payer ' + fcfa(montant) + ' via WhatsApp'}</a>` : ''}
        ${lien ? '<p class="aide">Après votre paiement Mobile Money, envoyez-nous la référence reçue sur WhatsApp : nous validons et votre reçu apparaît ici.</p>' : ''}</div>`;

    const cartesCommandes = (s2.commandes || []).map((o) => {
      const v = o.variante && typeof o.variante === 'object' ? Object.entries(o.variante).map(([k, x]) => `${k} : ${x}`).join(', ') : '';
      const etapes = ['annulee', 'a_rembourser', 'remboursee'].includes(o.statut) ? '' : frise(ETAPES_CAMPAGNE, o.campagne_statut === 'echec_quota' ? '' : o.campagne_statut);
      return `<div class="carte suivi-carte">
        <div class="suivi-tete">${o.image ? `<img src="${esc(urlImageCampagne(o.image))}" alt="">` : ''}
          <div><h2>${esc(o.titre)}</h2><p class="discret">${o.quantite} pièce${o.quantite > 1 ? 's' : ''}${v ? ' · ' + esc(v) : ''} · ${fcfa(o.montant)} ${o.type_prix === 'TTC' ? 'tout compris' : 'hors taxes'}</p>${badge(o.statut)}</div></div>
        ${o.statut === 'en_attente_paiement' ? `<p>Pour réserver votre place, réglez <b>${fcfa(o.montant)}</b> avant la clôture du ${esc(date(o.date_cloture)).replace(/\.$/, '')}.</p>
          ${payer(o.montant, o.lien_paiement, `Bonjour, je souhaite payer ma commande de ${fcfa(o.montant)} : ${o.titre}, ${o.quantite} pièce${o.quantite > 1 ? 's' : ''}${v ? ' (' + v + ')' : ''}.`)}` : ''}
        ${etapes}
        ${blocColis(colisDe('commande_id', o.id))}
      </div>`;
    }).join('');

    const cartesDemandes = (s2.demandes || []).map((d) => {
      const devis = docs.find((x) => x.type === 'devis' && x.demande_id === d.id);
      return `<div class="carte suivi-carte">
        <h2>Sur mesure : ${esc((d.description || '').slice(0, 80))}</h2>
        <p class="discret">${d.quantite} pièce${d.quantite > 1 ? 's' : ''}${d.montant ? ' · ' + fcfa(d.montant) + (d.type_prix === 'TTC' ? ' tout compris' : ' hors taxes') : ''}</p>${badge(d.statut)}
        ${d.statut === 'nouvelle' ? '<p>Nous cherchons votre produit et vous envoyons notre meilleure proposition sous 48 h.</p>' : ''}
        ${['devis_envoye', 'acceptee'].includes(d.statut) ? `<p>Votre devis est prêt${devis ? ` : <a href="#/suivi/${esc(token)}/doc/${devis.id}">voir le devis ${esc(devis.numero)}</a>` : ''}. Pour l'accepter, payez <b>${fcfa(d.montant)}</b> :</p>
          ${payer(d.montant, d.lien_paiement, `Bonjour, j'accepte le devis${devis ? ' ' + devis.numero : ''} et je souhaite payer ${fcfa(d.montant)} pour : ${(d.description || '').slice(0, 60)}.`)}` : ''}
        ${['refusee', 'annulee'].includes(d.statut) ? '' : frise(ETAPES_DEMANDE, d.statut)}
        ${blocColis(colisDe('demande_id', d.id))}
      </div>`;
    }).join('');

    const listeDocs = docs.length ? `<div class="carte"><h2>Mes documents</h2>${docs.map((x) => `<a class="ligne-info" href="#/suivi/${esc(token)}/doc/${x.id}" style="text-decoration:none;color:inherit">
        <span>${esc(window.IP_DOCS.libelle(x.type))} n° ${esc(x.numero)}</span><span class="discret">${x.total ? fcfa(x.total) + ' · ' : ''}${esc(date(x.cree_le))}</span></a>`).join('')}</div>` : '';

    vue.innerHTML = `
      <div class="suivi-entete">
        <h1>Bonjour ${esc(cl.prenom || '')} 👋</h1>
        <p>Voici le suivi de vos commandes Import Public. Votre référence client : <b>${esc(cl.reference || '')}</b></p>
        ${wa('') ? `<a class="btn btn-wa btn-petit" href="${wa('Bonjour, j\'ai une question sur ma commande.')}" target="_blank" rel="noopener">Une question ? Écrivez-nous sur WhatsApp</a>` : ''}
      </div>
      ${cartesCommandes}${cartesDemandes}
      ${!cartesCommandes && !cartesDemandes ? '<div class="carte vide">Aucune commande pour le moment.</div>' : ''}
      ${listeDocs}
      ${cl.a_un_acces ? `<div class="carte"><p>Vous avez aussi un accès au site : <a href="#/compte">connectez-vous</a> pour voir vos messages et commander directement.</p></div>`
        : `<details class="carte suivi-acces"><summary><b>👉 Créer mon compte Import Public</b> · en 1 minute, pour commander vous-même et être prévenu automatiquement</summary>
          <form id="form-acces">
            <p class="aide">Tout votre historique sera conservé. Ce lien de suivi continuera de fonctionner.</p>
            <label for="ac-email">Votre adresse e-mail</label><input id="ac-email" type="email" required autocomplete="email">
            <label for="ac-mdp">Choisissez un mot de passe</label><input id="ac-mdp" type="password" minlength="8" required autocomplete="new-password">
            <button class="btn" style="margin-top:12px">Créer mon accès</button>
          </form></details>`}
      <p class="discret" style="text-align:center;margin-top:18px">Ce lien est personnel : ne le partagez pas.</p>`;
    const f = document.getElementById('form-acces');
    if (f && params && params.get('acces')) {
      const det = f.closest('details'); det.open = true;
      setTimeout(() => det.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
    }
    if (f) f.addEventListener('submit', (ev) => {
      ev.preventDefault();
      occupe(f.querySelector('button'), async () => {
        const email = document.getElementById('ac-email').value.trim();
        const mdp = document.getElementById('ac-mdp').value;
        const { data, error: e } = await sb.functions.invoke('clients-whatsapp', { body: { action: 'activer', token, email, motdepasse: mdp } });
        if (e || !data || !data.ok) { toast((data && data.message) || 'Création impossible, réessayez.', 'ko'); return; }
        const { error: e2 } = await sb.auth.signInWithPassword({ email, password: mdp });
        if (e2) { toast('Accès créé. Connectez-vous avec votre e-mail.', 'ok'); location.hash = '#/compte'; return; }
        await chargerProfil(); majEntete();
        toast('Votre accès est créé, bienvenue !');
        location.hash = '#/colis';
      });
    });
  }

  async function vueAvis(colisId) {
    if (!exigerCompte()) return;
    const [{ data: k }, { data: deja }] = await Promise.all([
      sb.from('colis').select('id,reference,statut,commande_id,demande_id,commandes(campagnes(titre,image_url)),demandes(description)').eq('id', colisId).maybeSingle(),
      sb.from('avis').select('note,commentaire').eq('colis_id', colisId).maybeSingle()
    ]);
    if (!k) { vue.innerHTML = '<div class="carte vide">Colis introuvable.</div>'; return; }
    const titre = (k.commandes && k.commandes.campagnes && k.commandes.campagnes.titre) || (k.demandes && k.demandes.description) || 'votre article';
    let note = deja ? deja.note : 0;
    vue.innerHTML = `
      <a class="retour" href="#/colis">← Mes colis</a>
      <form class="carte avis-carte" id="form-avis">
        <h1>Votre avis</h1>
        <p>Que pensez-vous de « ${esc(titre)} » ? Votre retour nous aide à améliorer notre service et permet aussi à d'autres clients de commander en toute confiance.</p>
        <div class="etoiles" role="radiogroup" aria-label="Note sur 5">${[1, 2, 3, 4, 5].map((i) => `<button type="button" data-n="${i}" aria-label="${i} sur 5">★</button>`).join('')}</div>
        <p class="discret" id="avis-libelle"></p>
        <label for="avis-txt">Quelques mots sur votre expérience <small class="discret">(facultatif)</small></label>
        <textarea id="avis-txt" maxlength="1000" placeholder="Qualité du produit, délai, retrait au point…">${esc((deja && deja.commentaire) || '')}</textarea>
        <button class="btn btn-large" style="margin-top:12px">${deja ? 'Mettre à jour mon avis' : 'Envoyer mon avis'}</button>
      </form>`;
    const LIB = ['', 'Pas satisfait', 'Peut mieux faire', 'Correct', 'Satisfait', 'Très satisfait'];
    const peindre = () => {
      vue.querySelectorAll('.etoiles button').forEach((b) => b.classList.toggle('on', Number(b.dataset.n) <= note));
      document.getElementById('avis-libelle').textContent = note ? LIB[note] : 'Touchez une étoile pour noter.';
    };
    peindre();
    vue.querySelectorAll('.etoiles button').forEach((b) => b.addEventListener('click', () => { note = Number(b.dataset.n); peindre(); }));
    document.getElementById('form-avis').addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (!note) { toast('Choisissez une note de 1 à 5 étoiles', 'ko'); return; }
      occupe(ev.target.querySelector('button'), async () => {
        const { error: e } = await sb.rpc('donner_avis', { p_colis: colisId, p_note: note, p_commentaire: document.getElementById('avis-txt').value });
        if (e) { toast(msgErreur(e), 'ko'); return; }
        vue.innerHTML = `<div class="carte vide"><span class="dm-cube grand">${window.ICO.coche}</span><h1>Merci pour votre avis !</h1>
          <p>Votre retour compte beaucoup pour nous. À bientôt sur Import Public !</p><a class="btn" href="#/">Voir les articles</a></div>`;
      });
    });
  }

  // Liste des documents d'une demande ou d'une commande
  async function blocDocuments(col, val) {
    const { data } = await sb.from('documents').select('id,numero,type,total,remplace,cree_le').eq(col, val).order('cree_le', { ascending: false });
    if (!data || !data.length) return '';
    return `<div class="carte"><h2>Mes documents</h2><div class="liste-docs">${data.map((d) => `
      <a href="#/document/${d.id}"><span><b>${esc(window.IP_DOCS.libelle(d.type))}</b> <small>n° ${esc(d.numero)} · ${esc(date(d.cree_le))}${d.remplace ? ' · remplacé' : ''}</small></span>
      <b>${d.type === 'bon_retrait' ? 'Code' : fcfa(d.total)}</b></a>`).join('')}</div></div>`;
  }

  // ------------------------------------------------------------------
  // Compte : connexion, inscription, profil
  // ------------------------------------------------------------------
  function vueCompte(_, params) {
    const retour = params.get('retour');
    const allerApres = () => { location.hash = '#' + (retour || '/colis'); };

    if (etat.session) {
      const p = etat.profil || {};
      const I = window.ICO;
      const carteAC = etat.ac
        ? `<a class="carte carte-ac" href="#/ac"><span class="carte-ac-ico">${I.personnes}</span>
             <div><b>Espace Ambassadeur Commercial</b><span>${etat.ac.statut === 'actif' ? 'Votre lien, vos clients, vos commissions' : etat.ac.statut === 'en_attente' ? 'Candidature en cours de validation' : 'Statut suspendu'}</span></div>${I.fleche}</a>`
        : `<a class="carte carte-ac" href="#/ambassadeur"><span class="carte-ac-ico">${I.personnes}</span>
             <div><b>Devenir Ambassadeur Commercial</b><span>Facultatif · Faites connaître Import Public, aidez vos proches et gagnez des commissions</span></div>${I.fleche}</a>`;
      // Membres de l'équipe : accès direct à l'espace équipe (application séparée, installable sur le téléphone)
      const carteEquipe = ['admin', 'assistant', 'groupeur', 'representant', 'partenaire'].includes(p.role)
        ? `<a class="carte carte-ac carte-equipe" href="${esc(cfg.urlEquipe)}/" target="_blank" rel="noopener"><span class="carte-ac-ico">${I.engrenage}</span>
             <div><b>Espace équipe</b><span>${p.role === 'admin' ? 'Administration' : p.role === 'assistant' ? 'Assistant' : 'Point de retrait'} · ouvrez-le puis « Ajouter à l'écran d'accueil » pour l'avoir en application</span></div>${I.fleche}</a>`
        : '';
      vue.innerHTML = `
        <h1>Mon compte</h1>
        ${!p.telephone ? `<div class="alerte alerte-alerte"><b>Dernière étape : votre numéro WhatsApp.</b>
          C'est sur ce numéro que nous vous prévenons à chaque étape de votre commande.</div>` : ''}
        <div class="deux-colonnes"><div class="colonne">
        <div class="carte reference-client"><span>Votre référence client</span><b>${esc(p.reference || '-')}</b>
          <small>Communiquez-la à un ambassadeur ou à notre équipe pour être retrouvé rapidement.</small></div>
        ${carteEquipe}
        ${marchands.cartesCompte()}
        ${carteAC}
        <div data-zone-notifs id="zone-alertes"></div>
        </div><div class="colonne">
        <form class="carte" id="form-profil">
          <label for="p-nom">Nom complet</label><input id="p-nom" required value="${esc(p.nom_complet || '')}">
          <label for="p-tel">Numéro WhatsApp</label><input id="p-tel" type="tel" inputmode="tel" required value="${esc(p.telephone || '')}">
          <div class="rangee">
            <div><label for="p-pays">Pays</label><select id="p-pays">${optionsPays(p.pays)}</select></div>
            <div><label for="p-region">Région</label><input id="p-region" list="p-regions" value="${esc(p.region || '')}" placeholder="Ex. : Grand Lomé">
              <datalist id="p-regions">${listeRegions(p.pays || 'TG')}</datalist></div>
          </div>
          <div class="aide">Nous en avons besoin pour savoir où acheminer vos colis.</div>
          <label>Email</label><input value="${esc(etat.session.user.email || '')}" disabled>
          <button class="btn btn-large" style="margin-top:14px">Enregistrer</button>
        </form>
        <button class="btn btn-second btn-large" id="deconnexion">Se déconnecter</button>
        </div></div>`;
      document.getElementById('form-profil').addEventListener('submit', (ev) => {
        ev.preventDefault();
        occupe(ev.target.querySelector('button'), async () => {
          const { error } = await sb.from('profils').update({
            nom_complet: document.getElementById('p-nom').value.trim(),
            telephone: normTel(document.getElementById('p-tel').value, document.getElementById('p-pays').value),
            pays: document.getElementById('p-pays').value,
            region: document.getElementById('p-region').value.trim() || null
          }).eq('id', etat.session.user.id);
          if (error) { toast(/duplicate|unique/i.test(error.message) ? 'Ce numéro est déjà utilisé par un autre compte.' : msgErreur(error), 'ko'); return; }
          const etaitIncomplet = !p.telephone;
          await chargerProfil(); majEntete(); toast('Enregistré');
          if (etaitIncomplet && etat.profil && etat.profil.telephone) location.hash = '#' + (retour || '/');
        });
      });
      const za = document.getElementById('zone-alertes');
      notifs.remplirCarte(za).then(() => { if (params.get('alertes')) za.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
      document.getElementById('p-pays').addEventListener('change', (e) => {
        document.getElementById('p-regions').innerHTML = listeRegions(e.target.value);
      });
      document.getElementById('deconnexion').addEventListener('click', async () => {
        try { await sb.auth.signOut(); } finally {
          // Ceinture et bretelles : on repart d'une page propre
          location.hash = '#/'; location.reload();
        }
      });
      return;
    }

    vue.innerHTML = `
      <div class="deux-colonnes"><div class="colonne">
      <h1>Bienvenue</h1>
      <p class="discret">Un compte vous permet de commander, de recevoir nos prix et de suivre vos colis.</p>
      <div class="onglets"><button data-t="connexion" class="actif">Connexion</button><button data-t="inscription">Créer un compte</button></div>
      <form class="carte" id="form-connexion">
        <label for="c-email">Email</label><input id="c-email" type="email" inputmode="email" autocomplete="email" required>
        <label for="c-mdp">Mot de passe</label><input id="c-mdp" type="password" autocomplete="current-password" required>
        <button class="btn btn-large" style="margin-top:14px">Se connecter</button>
        <p style="margin-top:12px"><button type="button" class="btn btn-lien" id="oubli">Mot de passe oublié ?</button></p>
      </form>
      <form class="carte" id="form-inscription" hidden>
        ${parrainValide() ? `<div class="alerte alerte-info" id="bandeau-invitation">Vous avez été invité par un Ambassadeur Commercial d'Import Public.
          Il sera enregistré comme la personne qui vous a fait découvrir Import Public (cela ne change rien pour vous).
          <button type="button" class="btn btn-lien" id="retirer-invitation">Ne pas l'associer</button></div>` : ''}
        <label for="i-nom">Nom complet</label><input id="i-nom" autocomplete="name" required>
        <div class="rangee">
          <div><label for="i-pays">Pays</label><select id="i-pays" autocomplete="country">${optionsPays('TG')}</select></div>
          <div><label for="i-region">Région</label><input id="i-region" list="i-regions" placeholder="Ex. : Grand Lomé" required>
            <datalist id="i-regions">${listeRegions('TG')}</datalist></div>
        </div>
        <label for="i-tel">Numéro WhatsApp</label><input id="i-tel" type="tel" inputmode="tel" autocomplete="tel" placeholder="90 00 00 00" required>
        <div class="aide">C'est sur ce numéro que nous vous prévenons à chaque étape.</div>
        <label for="i-email">Email</label><input id="i-email" type="email" inputmode="email" autocomplete="email" required>
        <label for="i-mdp">Mot de passe</label><input id="i-mdp" type="password" autocomplete="new-password" minlength="6" required>
        <div class="aide">6 caractères minimum.</div>
        <button class="btn btn-large" style="margin-top:14px">Créer mon compte</button>
      </form>
      <div id="message-compte"></div>
      </div><div class="colonne colonne-collante">
        <div class="carte"><h2>Avec votre compte</h2>
          <ul class="liste-coches"><li>Réservez votre part des campagnes en cours</li><li>Recevez nos prix pour vos demandes sur mesure</li>
          <li>Suivez chaque colis, de la Chine jusqu'à Lomé</li><li>Retrouvez l'historique de vos paiements</li></ul></div>
      </div></div>`;

    const message = (html, ton) => { document.getElementById('message-compte').innerHTML = `<div class="alerte alerte-${ton}">${html}</div>`; };
    document.querySelectorAll('.onglets button').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll('.onglets button').forEach((x) => x.classList.toggle('actif', x === b));
      document.getElementById('form-connexion').hidden = b.dataset.t !== 'connexion';
      document.getElementById('form-inscription').hidden = b.dataset.t !== 'inscription';
      document.getElementById('message-compte').innerHTML = '';
    }));
    if (params.get('inscription')) { const bi = document.querySelector('.onglets button[data-t=inscription]'); if (bi) bi.click(); }

    const retirer = document.getElementById('retirer-invitation');
    if (retirer) retirer.addEventListener('click', () => {
      memo.ecrire('ip_parrain', null);
      document.getElementById('bandeau-invitation').remove();
      toast('Invitation retirée');
    });
    // Arrivée par un lien d'ambassadeur : on propose directement la création de compte
    if (parrainValide() && params.get('inscription') !== '0') {
      const b = document.querySelector('.onglets button[data-t="inscription"]');
      if (b && !retour) setTimeout(() => b.click(), 0);
    }

    document.getElementById('i-pays').addEventListener('change', (e) => {
      document.getElementById('i-regions').innerHTML = listeRegions(e.target.value);
      document.getElementById('i-region').value = '';
    });

    document.getElementById('form-connexion').addEventListener('submit', (ev) => {
      ev.preventDefault();
      occupe(ev.target.querySelector('button:not([type=button])'), async () => {
        const { error } = await sb.auth.signInWithPassword({
          email: document.getElementById('c-email').value.trim(), password: document.getElementById('c-mdp').value
        });
        if (error) { message(esc(msgErreur(error)), 'ko'); return; }
        await chargerProfil(); majEntete(); allerApres();
      });
    });

    document.getElementById('oubli').addEventListener('click', async () => {
      const email = document.getElementById('c-email').value.trim();
      if (!email) { message('Saisissez d\'abord votre email ci-dessus.', 'info'); return; }
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      message(error ? esc(msgErreur(error)) : 'Si un compte existe, un lien de réinitialisation vient d\'être envoyé.', error ? 'ko' : 'ok');
    });

    document.getElementById('form-inscription').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const paysChoisi = document.getElementById('i-pays').value;
      const tel = normTel(document.getElementById('i-tel').value, paysChoisi);
      if (tel.replace(/\D/g, '').length < 11) { message('Numéro WhatsApp incomplet.', 'ko'); return; }
      occupe(ev.target.querySelector('button[type=submit],button:not([type])'), async () => {
        const parrain = parrainValide();
        const meta = { nom_complet: document.getElementById('i-nom').value.trim(), telephone: tel,
                       pays: paysChoisi, region: document.getElementById('i-region').value.trim() };
        if (parrain) { meta.ac = parrain.code; meta.ac_vu_le = new Date(parrain.t).toISOString(); }
        if (sourceValide()) meta.src = sourceValide();
        const { data, error } = await sb.auth.signUp({
          email: document.getElementById('i-email').value.trim(),
          password: document.getElementById('i-mdp').value,
          options: {
            data: meta,
            emailRedirectTo: location.origin + location.pathname
          }
        });
        if (error) { message(esc(msgErreur(error)), 'ko'); return; }
        memo.ecrire('ip_parrain', null);
        if (data.session) { await chargerProfil(); majEntete(); toast('Compte créé, bienvenue !'); allerApres(); }
        else message('Compte créé. <b>Ouvrez l\'email que nous venons de vous envoyer</b> pour l\'activer, puis connectez-vous.', 'ok');
      });
    });
  }

  function vueReinitialiser() {
    vue.innerHTML = `<h1>Nouveau mot de passe</h1>
      <form class="carte" id="form-mdp"><label for="n-mdp">Nouveau mot de passe</label>
        <input id="n-mdp" type="password" minlength="6" autocomplete="new-password" required>
        <button class="btn btn-large" style="margin-top:14px">Enregistrer</button></form>`;
    document.getElementById('form-mdp').addEventListener('submit', (ev) => {
      ev.preventDefault();
      occupe(ev.target.querySelector('button'), async () => {
        const { error } = await sb.auth.updateUser({ password: document.getElementById('n-mdp').value });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast('Mot de passe modifié'); location.hash = '#/colis';
      });
    });
  }

  // Vendeurs / groupeurs (marchands.js) et envoi de colis (envois.js)
  const marchands = window.IP_MARCHANDS({ etat, vue });
  const envois = window.IP_ENVOIS({ etat, vue });

  // Espace Ambassadeur Commercial (fichier ambassadeur.js)
  const espaceAC = window.IP_AC({
    etat, vue, exigerCompte, chargerProfil, chargerPoints, champsCommande, brancherChamps, lireChamps, telLisible,
    rafraichir: () => router()
  });

  demarrer();
})();
