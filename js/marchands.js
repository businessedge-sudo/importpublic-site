// Import Public : vendeurs et groupeurs indépendants
//  - #/vendre            : candidature (vendeur ou groupeur)
//  - #/espace-vendeur    : tableau de bord du marchand (commandes, articles, campagnes, clients, fiche)
//  - #/boutique/<slug>   : boutique publique d'un marchand
// Le client paie directement le marchand (son lien ou ses numéros). Toutes les règles sont dans la base.
window.IP_MARCHANDS = function (ctx) {
  const { sb, cfg, fcfa, date, esc, waLien, badge, msgErreur, toast, occupe, compresserImage, urlImageCampagne, normTel, lib, lienArticlePublic, partagerArticle, copierPartageArticle } = window.IA;
  const { etat, vue } = ctx;
  const I = window.ICO;

  // ---------- Données partagées ----------
  const cacheMarchands = {};
  async function marchandDe(id) {
    if (!id) return null;
    if (!(id in cacheMarchands)) {
      const { data } = await sb.from('groupeurs').select('id,nom,nom_marchand,type,slug,verification,ville,whatsapp,lien_paiement_general,numero_marchand_tmoney,numero_marchand_flooz,paiement_reception,statut')
        .eq('id', id).maybeSingle();
      cacheMarchands[id] = data && data.type !== 'plateforme' ? data : null;
    }
    return cacheMarchands[id];
  }
  const nomM = (m) => (m && (m.nom_marchand || m.nom)) || '';
  const badgeM = (m) => m.verification === 'verifie'
    ? '<span class="badge badge-verifie" title="Boutique visitée par Import Public">✓ Vendeur vérifié</span>'
    : m.verification === 'identifie'
      ? '<span class="badge badge-identifie" title="Pièce d\'identité vérifiée par Import Public">🪪 Vendeur identifié</span>'
      : '<span class="badge badge-nouveau">Nouveau vendeur</span>';
  const lienBoutique = (m) => `${cfg.urlSite}/#/boutique/${m.slug}`;

  // Encadré « Vendu par … » sur les pages article / campagne
  async function blocVendeur(groupeurId) {
    const m = await marchandDe(groupeurId);
    if (!m) return '';
    return `<a class="vendu-par" href="#/boutique/${esc(m.slug)}">${I.boutique || I.colis}<span>Vendu par <b>${esc(nomM(m))}</b> ${badgeM(m)}<small>${esc(m.ville || '')} · voir la boutique</small></span>${I.fleche}</a>`;
  }

  // Paiement sécurisé : le client paie Import Public, qui reverse au marchand (clôture du groupage / article reçu)
  function blocPaiementMarchand(m, montant, texteWa) {
    const lien = ((etat.groupeur && etat.groupeur.lien_paiement_general) || '').trim();
    return `<div class="paiement-lien paiement-marchand">
        <p class="pm-ordre"><b>Paiement sécurisé</b> : vous payez Import Public, qui garde votre argent et le reverse à <b>${esc(nomM(m))}</b>
          ${m.type === 'groupeur' ? 'à la clôture du groupage' : 'seulement quand vous avez reçu votre article'}.</p>
        <div class="montant-saisir"><span>Montant à saisir</span><b>${fcfa(montant)}</b>
          <button type="button" class="btn btn-second btn-petit" data-copier-montant="${Number(montant) || 0}">Copier le montant</button></div>
        ${lien ? `<a class="btn btn-large btn-ok" href="${esc(lien)}" target="_blank" rel="noopener">📱 Payer ${fcfa(montant)} par Mobile Money</a>` : ''}
        ${m.paiement_reception ? '<p class="aide"><b>Vous préférez voir l\'article avant de payer ?</b> Avec ce vendeur, vous pouvez payer au retrait : au point de retrait, vous voyez l\'article, payez par Mobile Money avec ce même lien, puis repartez avec. Pas d\'espèces.</p>' : ''}
        <p class="aide">Pour votre sécurité, n'envoyez jamais d'argent directement à un vendeur avant d'avoir reçu votre article. Après le paiement, envoyez-nous la référence ci-dessous.</p>
      </div>`;
  }

  async function chargerMesMarchands() {
    if (!etat.session) { etat.mesMarchands = []; return []; }
    const [{ data }, { data: roles }] = await Promise.all([sb.rpc('mes_marchands'),
      sb.from('membres_marchand').select('marchand_id,role').eq('user_id', etat.session.user.id)]);
    etat.rolesMarchand = Object.fromEntries((roles || []).map((r) => [r.marchand_id, r.role]));
    etat.mesMarchands = data || [];
    return etat.mesMarchands;
  }
  const voit = (code) => (etat.fonctions || []).includes(code);

  const ROLE_ESPACE = { representant: 'Mon espace représentant', gestionnaire: 'Gestion de la boutique' };
  const ROLES = { proprietaire: 'Propriétaire / associé', gestionnaire: 'Secrétaire / gestionnaire', representant: 'Représentant' };
  const PAYS = { TG: 'Togo', BJ: 'Bénin', CI: 'Côte d\'Ivoire', GH: 'Ghana', BF: 'Burkina Faso', NE: 'Niger', ML: 'Mali', SN: 'Sénégal', NG: 'Nigeria', GN: 'Guinée', CM: 'Cameroun', GA: 'Gabon' };
  const nomPays = (c) => PAYS[(c || '').toUpperCase()] || c || '';
  const optionsPays = (sel) => Object.entries(PAYS).map(([c, n]) => `<option value="${c}"${c === (sel || '').toUpperCase() ? ' selected' : ''}>${n}</option>`).join('');
  const lienRep = (slug, code) => `${cfg.urlSite}/?rep=${encodeURIComponent(code)}#/boutique/${slug}`;

  // Cartes ajoutées sur la page « Mon compte »
  function cartesCompte() {
    let h = '';
    for (const m of etat.mesMarchands || []) {
      h += `<a class="carte carte-ac" href="#/espace-vendeur/${m.id}"><span class="carte-ac-ico">${I.colis}</span>
        <div><b>${ROLE_ESPACE[(etat.rolesMarchand || {})[m.id]] || (m.type === 'groupeur' ? 'Mon espace groupeur' : 'Mon espace vendeur')}</b>
          <span>${esc(nomM(m))} · ${(etat.rolesMarchand || {})[m.id] === 'representant' ? 'mon lien, mes ventes' : 'commandes, clients, paiements'}</span></div>${I.fleche}</a>`;
    }
    if (voit('marchands') && !(etat.mesMarchands || []).length) {
      h += `<a class="carte carte-ac" href="#/vendre"><span class="carte-ac-ico">${I.colis}</span>
        <div><b>Vendre sur Import Public</b><span>Ouvrez votre boutique ou lancez vos groupages, nous gérons le service client</span></div>${I.fleche}</a>`;
    }
    return h;
  }

  async function envoyerFichier(fichier, dossier) {
    const blob = await compresserImage(fichier, 1400, 0.82);
    const type = blob.type || 'image/jpeg';
    const ext = { 'image/png': 'png', 'image/webp': 'webp' }[type] || 'jpg';
    const chemin = `${dossier}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
    return { chemin, blob, type };
  }

  // ==================================================================
  // #/vendre : candidature
  // ==================================================================
  async function vueVendre() {
    if (!voit('marchands')) { vue.innerHTML = '<div class="carte vide">Bientôt disponible.</div>'; return; }
    if (!etat.session) {
      // Page de présentation pour les visiteurs : on crée d'abord son compte client, puis on revient ici
      vue.innerHTML = `<h1>Vendez sur Import Public</h1>
        <div class="deux-colonnes"><div class="colonne">
          <div class="carte"><h2>Vous vendez des articles ?</h2><ul class="liste-avantages">
            <li><b>Votre boutique en ligne</b>, avec son propre lien à partager.</li>
            <li><b>Paiement sécurisé</b> : vos clients paient Import Public, qui vous reverse tout dès qu'ils ont reçu leur article.</li>
            <li><b>1 mois gratuit</b>, puis à partir de 2 000 F par mois, sans commission.</li>
            <li><b>Livraison partout au Togo</b> par notre réseau de points de retrait.</li></ul></div>
          <div class="carte"><h2>Vous organisez des groupages ?</h2><ul class="liste-avantages">
            <li><b>Inscription gratuite</b> : 10 % de votre marge, seulement quand vous vendez.</li>
            <li><b>Jauge, paiements, suivi des colis et messages aux clients</b> automatiques : plus de listes à la main.</li>
            <li><b>Nous gérons le service client</b> et les points de retrait.</li></ul></div>
        </div><div class="colonne"><div class="carte">
          <h2>Commencer en 2 minutes</h2>
          <p>Créez d'abord votre compte Import Public (gratuit), puis remplissez le formulaire vendeur ou groupeur. Aucune pièce d'identité n'est demandée pour s'inscrire.</p>
          <a class="btn btn-large" href="#/compte?inscription=1&retour=${encodeURIComponent('/vendre')}">Créer mon compte</a>
          <a class="btn btn-second" style="margin-top:8px" href="#/compte?retour=${encodeURIComponent('/vendre')}">J'ai déjà un compte</a>
        </div></div></div>`;
      return;
    }
    const [{ data: cands }] = await Promise.all([
      sb.from('candidatures_marchand').select('*').eq('user_id', etat.session.user.id).order('cree_le', { ascending: false }),
      chargerMesMarchands()]);
    if ((etat.mesMarchands || []).length) { location.hash = '#/espace-vendeur/' + etat.mesMarchands[0].id; return; }
    const enCours = (cands || []).find((c) => c.statut === 'en_attente');
    const refusee = (cands || []).find((c) => c.statut === 'refusee');
    if (enCours) {
      vue.innerHTML = `<h1>Vendre sur Import Public</h1>
        <div class="carte"><h2>Demande en cours d'examen</h2>
        <p>Nous avons bien reçu votre demande pour <b>${esc(enCours.nom_boutique)}</b> (${enCours.type === 'groupeur' ? 'groupeur' : 'vendeur'}) le ${esc(date(enCours.cree_le))}.</p>
        <p class="discret">Notre équipe vérifie vos informations et vous répond dans votre messagerie, en général sous 48 h.</p></div>`;
      return;
    }
    const p = etat.profil || {};
    vue.innerHTML = `
      <h1>Vendre sur Import Public</h1>
      ${refusee ? `<div class="alerte alerte-alerte">Votre précédente demande n'a pas été validée : ${esc(refusee.motif_refus || '')}. Vous pouvez en refaire une.</div>` : ''}
      <div class="deux-colonnes"><div class="colonne">
      <div class="carte"><h2>Comment ça marche</h2>
        <ul class="liste-avantages" id="cand-explic"></ul>
        <p class="discret">Aucune pièce d'identité n'est demandée pour vous inscrire. Elle vous sera demandée avant votre premier versement, pour la sécurité de tous, et n'est jamais montrée aux clients.</p></div>
      </div><div class="colonne">
      <form class="carte" id="form-cand">
        <label>Je veux</label>
        <div class="choix-type"><label><input type="radio" name="type" value="vendeur" checked><span>Vendre mes articles<small>Boutique en ligne pour vos produits disponibles au Togo</small></span></label>
          <label><input type="radio" name="type" value="groupeur"><span>Lancer des groupages<small>Achats groupés depuis la Chine pour vos clients</small></span></label></div>
        <label for="c-nom" id="l-nom">Nom de votre boutique</label><input id="c-nom" required maxlength="60">
        <label for="c-cat" id="l-cat">Ce que vous vendez</label><input id="c-cat" maxlength="80">
        <label for="c-desc">Présentation (facultatif)</label><textarea id="c-desc" rows="3" maxlength="600"></textarea>
        <div class="rangee"><div><label for="c-ville">Ville</label><input id="c-ville" required value="${esc(p.region && /lom/i.test(p.region) ? 'Lomé' : '')}" placeholder="Lomé"></div>
          <div><label for="c-tel" id="l-tel">WhatsApp de la boutique</label><input id="c-tel" type="tel" required value="${esc(p.telephone || '')}"></div></div>
        <label for="c-adr" id="l-adr">Adresse ou quartier de la boutique</label><input id="c-adr" maxlength="160" placeholder="Ex. : Adidogomé, près du marché">
        <h3>Où vous verser votre argent</h3>
        <label for="c-lien">Votre lien de paiement (facultatif)</label><input id="c-lien" type="text" inputmode="url" placeholder="https://… (SasPay, Monniz…)">
        <div class="rangee"><div><label for="c-tm">Numéro T-Money</label><input id="c-tm" type="tel"></div>
          <div><label for="c-fl">numéro Flooz</label><input id="c-fl" type="tel"></div></div>
        <label for="c-photos" id="l-photos">Photos de votre boutique ou de vos articles (3 maximum)</label><input id="c-photos" type="file" accept="image/*" multiple>
        <button class="btn btn-large" style="margin-top:14px">Envoyer ma demande</button>
      </form></div></div>`;
    // Textes adaptés au choix : vendeur (boutique) ou groupeur (achats groupés)
    const EXPLIC = {
      vendeur: [
        '<b>Votre boutique en ligne</b>, avec son propre lien à partager sur vos statuts et dans vos groupes.',
        '<b>Paiement sécurisé</b> : vos clients paient Import Public, qui vous reverse tout dès qu\'ils ont reçu leur article. Ils achètent en confiance.',
        '<b>Paiement au retrait</b> possible si vous l\'acceptez : le client voit l\'article au point de retrait et paie par Mobile Money à Import Public avant de repartir. Jamais d\'espèces.',
        '<b>1 mois gratuit</b>, puis un abonnement à partir de 2 000 F par mois, <b>sans commission</b> sur vos ventes.',
        '<b>Nous gérons le service client</b> : suivi des commandes, messages à chaque étape, litiges.',
        'Vous suivez vos commandes, vos clients et vos gains depuis votre espace.'],
      groupeur: [
        '<b>Vous lancez vos achats groupés</b> depuis la Chine : produit, prix, quota, date de clôture. Import Public vérifie et publie.',
        '<b>Paiement sécurisé</b> : vos clients paient Import Public, qui vous reverse l\'argent à la clôture du groupage, pour payer le fournisseur.',
        '<b>Inscription gratuite</b> : Import Public retient 10 % de votre marge (prix de vente moins votre coût), seulement quand vous vendez.',
        '<b>Jauge, suivi des colis et messages aux clients</b> à chaque étape : plus de listes à tenir à la main.',
        '<b>Nous gérons le service client</b> et les points de retrait.',
        'Votre page a son propre lien à partager avec vos clients.']
    };
    const majType = () => {
      const t = document.querySelector('input[name=type]:checked').value;
      document.getElementById('cand-explic').innerHTML = EXPLIC[t].map((x) => `<li>${x}</li>`).join('');
      document.getElementById('l-nom').textContent = t === 'groupeur' ? 'Nom de votre activité de groupage' : 'Nom de votre boutique';
      document.getElementById('c-nom').placeholder = t === 'groupeur' ? 'Ex. : Kossi Import' : 'Ex. : Élégance Store';
      document.getElementById('l-cat').textContent = t === 'groupeur' ? 'Les produits que vous groupez' : 'Ce que vous vendez';
      document.getElementById('l-adr').textContent = t === 'groupeur' ? 'Votre adresse ou quartier' : 'Adresse ou quartier de la boutique';
      document.getElementById('l-tel').textContent = t === 'groupeur' ? 'Votre WhatsApp' : 'WhatsApp de la boutique';
      document.getElementById('l-photos').textContent = t === 'groupeur' ? 'Captures de vos précédents groupages ou de votre groupe WhatsApp (3 maximum)' : 'Photos de votre boutique ou de vos articles (3 maximum)';
      document.getElementById('c-cat').placeholder = t === 'groupeur' ? 'Ex. : électronique, accessoires auto, mode…' : 'Ex. : pagnes et couture, savons, sacs, cosmétiques…';
    };
    document.querySelectorAll('input[name=type]').forEach((x) => x.addEventListener('change', majType)); majType();

    document.getElementById('form-cand').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const v = (id) => document.getElementById(id).value.trim();
      if (!v('c-tm') && !v('c-fl')) { toast('Indiquez au moins un numéro Mobile Money pour recevoir vos versements', 'ko'); return; }
      occupe(ev.target.querySelector('button'), async () => {
        const uid = etat.session.user.id;
        const up = async (f) => {
          const x = await envoyerFichier(f, uid);
          const r = await sb.storage.from('candidatures').upload(x.chemin, x.blob, { contentType: x.type });
          if (r.error) throw r.error;
          return x.chemin;
        };
        const photos = [];
        for (const f of Array.from(document.getElementById('c-photos').files).slice(0, 3)) photos.push(await up(f));
        let lien = v('c-lien');
        if (lien && !/^https?:\/\//i.test(lien)) lien = 'https://' + lien;
        const { error } = await sb.from('candidatures_marchand').insert({
          type: ev.target.querySelector('input[name=type]:checked').value, nom_boutique: v('c-nom'), categorie: v('c-cat') || null,
          description: v('c-desc') || null, ville: v('c-ville'), adresse: v('c-adr') || null, telephone: normTel(v('c-tel'), 'TG'),
          lien_paiement: lien || null, numero_tmoney: v('c-tm') ? normTel(v('c-tm'), 'TG') : null, numero_flooz: v('c-fl') ? normTel(v('c-fl'), 'TG') : null,
          photos
        });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast('Demande envoyée ! Nous vous répondons dans votre messagerie.');
        vueVendre();
      });
    });
  }

  // ==================================================================
  // #/espace-vendeur/<id>/<onglet>
  // ==================================================================
  const ETAPES_GROUPAGE = [
    ['fournisseur_paye', 'Fournisseur payé'], ['expedie_entrepot', 'Expédié vers l\'entrepôt en Chine'], ['recu_entrepot', 'Reçu à l\'entrepôt'],
    ['depart', 'Départ (vol ou navire)'], ['arrive_port', 'Arrivé à Lomé'], ['dedouanement', 'Dédouanement terminé'], ['retire', 'Retiré, prêt à distribuer']];

  async function vueEspace(id, params, morceaux) {
    if (!etat.session) { location.hash = '#/compte'; return; }
    const mes = await chargerMesMarchands();
    if (!id) { if (mes.length) location.hash = '#/espace-vendeur/' + mes[0].id; else location.hash = '#/vendre'; return; }
    const monRole = (etat.rolesMarchand || {})[id] || null; // null : équipe Import Public
    if (monRole === 'representant') return vueRepresentant(id);
    const { data: e, error } = await sb.rpc('espace_marchand', { p_marchand: id });
    if (error) { vue.innerHTML = `<div class="carte vide">${esc(msgErreur(error))}</div>`; return; }
    const m = e.marchand;
    const onglet = morceaux[2] || 'tableau';
    const groupeur = m.type === 'groupeur';
    const entreprise = m.formule === 'entreprise';
    const onglets = [['tableau', 'Tableau de bord'], ['commandes', 'Commandes'], groupeur ? ['campagnes', 'Mes groupages'] : ['articles', 'Mes articles'],
      ...(monRole === 'gestionnaire' ? [] : [['gains', 'Mes gains']]), ...(entreprise || !monRole ? [['equipe', 'Équipe et pays']] : []),
      ['clients', 'Clients'], ['fiche', 'Ma boutique']];
    const aTraiter = e.commandes.filter((c) => (c.type === 'article' && c.statut === 'nouvelle') || c.declare).length;
    vue.innerHTML = `
      <div class="ev-tete"><div><h1>${esc(nomM(m))}</h1><p class="discret">${groupeur ? 'Espace groupeur' : 'Espace vendeur'} · ${badgeM(m)}${m.statut === 'suspendu' ? ' <span class="badge badge-ko">Suspendu</span>' : ''}</p></div></div>
      <div class="ev-onglets">${onglets.map(([k, l]) => `<a class="${k === onglet ? 'actif' : ''}" href="#/espace-vendeur/${id}/${k}">${l}${k === 'commandes' && aTraiter ? ` <span class="pastille">${aTraiter}</span>` : ''}</a>`).join('')}</div>
      <div id="ev-zone"></div>`;
    const zone = document.getElementById('ev-zone');
    const recharger = () => vueEspace(id, params, morceaux);
    if (onglet === 'tableau') tableau(zone, e, m);
    else if (onglet === 'commandes') commandes(zone, e, m, recharger);
    else if (onglet === 'articles') articles(zone, e, m, recharger);
    else if (onglet === 'campagnes') campagnes(zone, e, m, recharger);
    else if (onglet === 'clients') clients(zone, e);
    else if (onglet === 'gains') gains(zone, m).then(() => brancherIdentite(m, recharger));
    else if (onglet === 'fiche') fiche(zone, m, recharger);
    else if (onglet === 'equipe') equipe(zone, m, recharger);
  }

  // ==================================================================
  // Formule Entreprise : équipe, représentants par pays, ventes
  // ==================================================================
  const PERIODES = [[7, '7 jours'], [30, '30 jours'], [90, '3 mois'], [365, '12 mois'], [0, 'Tout']];
  function htmlTableauVentes(t, avecRep) {
    const ligne = (v) => `<tr><td>${esc(date(v.quand))}</td><td>${esc(v.produit || '')}${v.quantite > 1 ? ' × ' + v.quantite : ''}${v.client ? `<br><small class="discret">${esc(v.client)}</small>` : ''}</td>
      ${avecRep ? `<td>${esc(v.representant || '-')}</td>` : ''}<td>${esc(nomPays(v.pays))}</td><td>${fcfa(v.montant)}</td>
      <td><span class="badge badge-${v.source === 'plateforme' ? 'ok' : 'info'}">${v.source === 'plateforme' ? 'Import Public' : 'Déclarée'}</span>
      ${v.source === 'declaree' ? ` <button class="btn btn-lien btn-petit" data-suppr-vd="${v.id}" title="Supprimer">✕</button>` : ''}</td></tr>`;
    return `<div class="tuiles">
        <div class="tuile vert"><b>${fcfa(t.total.montant)}</b><span>Ventes (${t.total.ventes})</span></div>
        <div class="tuile bleu"><b>${fcfa(t.total.plateforme)}</b><span>Via Import Public</span></div>
        <div class="tuile orange"><b>${fcfa(t.total.declarees)}</b><span>Déclarées (hors plateforme)</span></div></div>
      ${avecRep ? `<div class="rangee-cartes">
        <div class="carte"><h2>Par représentant</h2>${t.par_representant.length ? `<table class="tableau"><thead><tr><th>Représentant</th><th>Pays</th><th>Ventes</th><th>Montant</th></tr></thead><tbody>
          ${t.par_representant.map((r) => `<tr><td>${esc(r.nom)}</td><td>${esc(nomPays(r.pays))}</td><td>${r.ventes}</td><td>${fcfa(r.montant)}</td></tr>`).join('')}</tbody></table>` : '<p class="discret">Aucune vente sur la période.</p>'}</div>
        <div class="carte"><h2>Par pays</h2>${t.par_pays.length ? `<table class="tableau"><thead><tr><th>Pays</th><th>Ventes</th><th>Montant</th></tr></thead><tbody>
          ${t.par_pays.map((r) => `<tr><td>${esc(nomPays(r.pays))}</td><td>${r.ventes}</td><td>${fcfa(r.montant)}</td></tr>`).join('')}</tbody></table>` : '<p class="discret">Aucune vente sur la période.</p>'}</div></div>` : ''}
      <div class="carte"><h2>Dernières ventes</h2>${t.dernieres.length ? `<div class="tableau-defile"><table class="tableau"><thead><tr><th>Date</th><th>Produit</th>${avecRep ? '<th>Représentant</th>' : ''}<th>Pays</th><th>Montant</th><th></th></tr></thead>
        <tbody>${t.dernieres.map(ligne).join('')}</tbody></table></div>` : '<p class="discret">Aucune vente sur la période.</p>'}</div>`;
  }
  function htmlDeclarer(membres, estRep) {
    const reps = (membres || []).filter((x) => x.role === 'representant');
    return `<form class="carte" id="form-vd"><h2>Déclarer une vente faite hors Import Public</h2>
      <p class="discret">Pour les ventes conclues directement (clients d'un autre pays, vente en boutique…) : elles apparaissent dans les chiffres ${estRep ? 'de votre entreprise' : 'par représentant et par pays'}. Import Public ne prend rien dessus.</p>
      <div class="rangee"><div><label>Produit</label><input name="produit" required></div><div><label>Quantité</label><input name="qte" type="number" min="1" value="1"></div></div>
      <div class="rangee"><div><label>Montant total (F CFA)</label><input name="montant" type="number" min="0" required></div>
        <div><label>Pays du client</label><select name="pays"><option value="">${estRep ? 'Mon pays' : 'Pays du représentant (ou Togo)'}</option>${optionsPays('')}</select></div></div>
      <div class="rangee"><div><label>Client (facultatif)</label><input name="client"></div><div><label>Date</label><input name="date" type="date" value="${new Date().toISOString().slice(0, 10)}"></div></div>
      ${!estRep && reps.length ? `<label>Représentant</label><select name="rep"><option value="">Aucun (vente de la boutique)</option>${reps.map((r) => `<option value="${r.user_id}">${esc(r.nom || r.email)} · ${esc(nomPays(r.pays))}</option>`).join('')}</select>` : ''}
      <button class="btn" style="margin-top:12px">Enregistrer la vente</button></form>`;
  }
  function brancherVentes(id, recharger) {
    const f = document.getElementById('form-vd');
    if (f) f.addEventListener('submit', (ev) => {
      ev.preventDefault();
      occupe(f.querySelector('button'), async () => {
        const { error } = await sb.rpc('declarer_vente', { p_marchand: id, p_produit: f.produit.value, p_quantite: Number(f.qte.value) || 1, p_montant: Number(f.montant.value),
          p_pays: f.pays.value || null, p_client: f.client.value || null, p_telephone: null, p_date: f.date.value || null, p_note: null, p_representant: f.rep ? (f.rep.value || null) : null });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast('Vente enregistrée'); recharger();
      });
    });
    vue.querySelectorAll('[data-suppr-vd]').forEach((b) => b.addEventListener('click', () => {
      if (!confirm('Supprimer cette vente déclarée ?')) return;
      occupe(b, async () => {
        const { error } = await sb.rpc('supprimer_vente_declaree', { p_id: b.dataset.supprVd });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast('Vente supprimée'); recharger();
      });
    }));
    vue.querySelectorAll('[data-periode]').forEach((b) => b.addEventListener('click', () => { etat.periodeEntreprise = Number(b.dataset.periode); recharger(); }));
  }
  const htmlPeriodes = () => `<div class="filtres">${PERIODES.map(([j, l]) => `<button type="button" class="filtre${(etat.periodeEntreprise ?? 30) === j ? ' actif' : ''}" data-periode="${j}">${l}</button>`).join('')}</div>`;
  const copier = async (txt) => { try { await navigator.clipboard.writeText(txt); toast('Lien copié'); } catch { prompt('Copiez le lien :', txt); } };

  async function equipe(zone, m, recharger) {
    const jours = etat.periodeEntreprise ?? 30;
    const [{ data: t, error: e1 }, { data: mb, error: e2 }] = await Promise.all([
      sb.rpc('tableau_entreprise', { p_marchand: m.id, p_jours: jours || null }), sb.rpc('membres_boutique', { p_marchand: m.id })]);
    if (e1 || e2) { zone.innerHTML = `<div class="carte vide">${esc(msgErreur(e1 || e2))}</div>`; return; }
    const gerer = mb.peut_gerer;
    zone.innerHTML = `${m.formule !== 'entreprise' ? '<div class="alerte alerte-info">Cette boutique n\'est pas en formule Entreprise : seule l\'équipe Import Public peut gérer ses membres.</div>' : ''}
      ${gerer ? `<div class="carte"><h2>Ajouter quelqu'un à votre équipe</h2>
        <p class="discret">Choisissez son rôle : nous créons un lien d'invitation à lui envoyer sur WhatsApp. Il crée son compte avec l'e-mail de son choix et rejoint votre boutique. Pas besoin de son e-mail.</p>
        <div class="choix-roles">
          <button type="button" class="choix-role" data-inviter="gestionnaire"><b>Secrétaire / gestionnaire</b><span>Traite les commandes et les articles, ne voit pas vos gains</span></button>
          <button type="button" class="choix-role" data-inviter="proprietaire"><b>Associé</b><span>Voit et gère tout, comme vous</span></button>
          <button type="button" class="choix-role" data-inviter="representant"><b>Représentant dans un pays</b><span>Son lien personnel, ses ventes, contact des clients de son pays</span></button>
        </div>
        <div id="zone-invit"></div></div>` : ''}
      ${htmlPeriodes()}${htmlTableauVentes(t, true)}
      ${htmlDeclarer(mb.membres, false)}
      <div class="carte"><h2>Équipe</h2>
        <p class="discret">Le propriétaire voit tout. Le gestionnaire (secrétaire) traite les commandes, sans accès aux gains. Chaque représentant a son lien personnel et ne voit que ses ventes.</p>
        <div class="tableau-defile"><table class="tableau"><thead><tr><th>Membre</th><th>Rôle</th><th>Pays</th><th>Lien du représentant</th>${gerer ? '<th></th>' : ''}</tr></thead><tbody>
        ${mb.membres.map((x) => `<tr><td>${esc(x.nom || '')}<br><small class="discret">${esc(x.email || '')}${x.whatsapp ? ' · ' + esc(x.whatsapp) : ''}</small></td>
          <td>${esc(ROLES[x.role] || x.role)}</td><td>${esc(nomPays(x.pays))}${x.zone ? `<br><small class="discret">${esc(x.zone)}</small>` : ''}</td>
          <td>${x.code_lien ? `<button class="btn btn-second btn-petit" data-copier-rep="${esc(lienRep(m.slug, x.code_lien))}">Copier son lien</button>` : ''}</td>
          ${gerer ? `<td>${x.role === 'proprietaire' ? '' : `<button class="btn btn-lien btn-petit" data-retirer="${x.user_id}">Retirer</button>`}</td>` : ''}</tr>`).join('')}
        ${(mb.invitations || []).map((i) => `<tr><td>${i.email ? esc(i.email) : 'Invitation par lien'}<br><small class="discret">${i.email ? 'en attente : doit créer son compte avec cet e-mail' : 'en attente : lien valable jusqu\'au ' + esc(date(i.expire_le))}</small></td><td>${esc(ROLES[i.role] || i.role)}</td>
          <td>${esc(nomPays(i.pays))}</td><td>${i.email ? `<button class="btn btn-second btn-petit" data-msg-inv="${esc(i.email)}">Copier le message</button>`
            : `<button class="btn btn-second btn-petit" data-copier-lien-invit="${esc(i.token)}" data-role="${i.role}">Copier le message</button>`}</td>
          ${gerer ? `<td><button class="btn btn-lien btn-petit" data-annuler-inv="${i.id}">Annuler</button></td>` : ''}</tr>`).join('')}</tbody></table></div></div>
      ${gerer ? `<form class="carte" id="form-membre"><h2>Ou ajouter par e-mail</h2>
        <p class="discret">Si la personne n'a pas encore de compte, elle obtient son accès dès qu'elle s'inscrit avec cet e-mail. Pour modifier un membre, saisissez à nouveau son e-mail.</p>
        <div class="rangee"><div><label>E-mail du compte</label><input name="email" type="email" required></div>
          <div><label>Rôle</label><select name="role"><option value="representant">Représentant</option><option value="gestionnaire">Secrétaire / gestionnaire</option>
            ${!etat.rolesMarchand || !etat.rolesMarchand[m.id] ? '<option value="proprietaire">Propriétaire / associé</option>' : ''}</select></div></div>
        <div class="rangee"><div><label>Pays</label><select name="pays"><option value="">-</option>${optionsPays('')}</select></div><div><label>Ville ou zone</label><input name="zone" placeholder="Abidjan, Cotonou…"></div></div>
        <div class="rangee"><div><label>WhatsApp professionnel</label><input name="wa" type="tel" placeholder="+225…"></div>
          <div><label class="case" style="margin-top:28px"><input type="checkbox" name="public" checked> Afficher ce contact aux clients de son pays</label></div></div>
        <button class="btn" style="margin-top:12px">Enregistrer</button></form>` : ''}
      <form class="carte" id="form-inter"><h2>Clients hors du Togo</h2>
        <p class="discret">Import Public livre au Togo. Les clients d'un autre pays voient sur votre boutique le WhatsApp de vos représentants dans leur pays, et à défaut ce numéro (votre secrétaire par exemple).</p>
        <label>WhatsApp pour les clients étrangers</label><input name="wa" type="tel" value="${esc(mb.contact_international || '')}" placeholder="+228…">
        <button class="btn btn-second" style="margin-top:12px">Enregistrer</button></form>`;
    brancherVentes(m.id, recharger);
    const lienInvit = (tok) => `${cfg.urlSite}/?invitation=1#/invitation/${tok}`;
    const texteInvit = (role, tok) => `Bonjour, je vous invite à rejoindre ${nomM(m)} sur Import Public en tant que ${ROLES[role].toLowerCase()}. `
      + `Ouvrez ce lien, créez votre compte (ou connectez-vous) et acceptez l'invitation : ${lienInvit(tok)}`;
    zone.querySelectorAll('[data-inviter]').forEach((b) => b.addEventListener('click', () => {
      const role = b.dataset.inviter;
      const zi = document.getElementById('zone-invit');
      zi.innerHTML = `<form class="carte-interne" id="form-invit">
        ${role === 'representant' ? `<div class="rangee"><div><label>Pays</label><select name="pays" required><option value="">Choisissez</option>${optionsPays('')}</select></div>
          <div><label>Ville ou zone (facultatif)</label><input name="zone" placeholder="Accra, Dakar…"></div></div>` : ''}
        <button class="btn" style="margin-top:8px">Créer le lien d'invitation : ${esc(ROLES[role])}</button></form>`;
      document.getElementById('form-invit').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const f = ev.target;
        occupe(f.querySelector('button'), async () => {
          const { data: tok, error } = await sb.rpc('creer_lien_invitation', { p_marchand: m.id, p_role: role, p_pays: f.pays ? f.pays.value : null, p_zone: f.zone ? f.zone.value.trim() || null : null });
          if (error) { toast(msgErreur(error), 'ko'); return; }
          const txt = texteInvit(role, tok);
          zi.innerHTML = `<div class="alerte alerte-ok" style="margin-top:10px"><b>Lien prêt.</b> Envoyez-le à la personne : il ne sert qu'une fois et reste valable 14 jours.
            <div class="boutons" style="margin-top:8px"><a class="btn btn-ok btn-petit" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(txt)}">Envoyer sur WhatsApp</a>
              <button type="button" class="btn btn-second btn-petit" id="copier-invit">Copier le message</button></div></div>`;
          document.getElementById('copier-invit').addEventListener('click', () => copier(txt));
        });
      });
    }));
    zone.querySelectorAll('[data-copier-lien-invit]').forEach((b) => b.addEventListener('click', () => copier(texteInvit(b.dataset.role, b.dataset.copierLienInvit))));
    zone.querySelectorAll('[data-copier-rep]').forEach((b) => b.addEventListener('click', () => copier(b.dataset.copierRep)));
    zone.querySelectorAll('[data-msg-inv]').forEach((b) => b.addEventListener('click', () => copier(`Bonjour, vous êtes invité(e) dans l'équipe de ${nomM(m)} sur Import Public. `
      + `Connectez-vous, ou créez votre compte, avec l'adresse e-mail ${b.dataset.msgInv} ici : ${cfg.urlSite}/#/compte?inscription=1 Votre espace apparaîtra ensuite dans « Mon compte ».`)));
    zone.querySelectorAll('[data-annuler-inv]').forEach((b) => b.addEventListener('click', () => occupe(b, async () => {
      const { error } = await sb.rpc('annuler_invitation', { p_id: b.dataset.annulerInv }); if (error) toast(msgErreur(error), 'ko'); else recharger();
    })));
    zone.querySelectorAll('[data-retirer]').forEach((b) => b.addEventListener('click', () => {
      if (!confirm('Retirer ce membre de la boutique ?')) return;
      occupe(b, async () => {
        const { error } = await sb.rpc('retirer_membre', { p_marchand: m.id, p_user: b.dataset.retirer });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast('Membre retiré'); recharger();
      });
    }));
    const fm = document.getElementById('form-membre');
    if (fm) fm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      occupe(fm.querySelector('button'), async () => {
        const wa = fm.wa.value.trim();
        const { data: r, error } = await sb.rpc('gerer_membre', { p_marchand: m.id, p_email: fm.email.value.trim(), p_role: fm.role.value, p_pays: fm.pays.value || null,
          p_zone: fm.zone.value.trim() || null, p_whatsapp: wa ? normTel(wa, fm.pays.value || 'TG') : null, p_contact_public: fm.public.checked });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast(r && r.invitation ? 'Invitation enregistrée : envoyez-lui le message d\'invitation' : 'Membre enregistré, il est prévenu'); recharger();
      });
    });
    const fi = document.getElementById('form-inter');
    fi.addEventListener('submit', (ev) => {
      ev.preventDefault();
      occupe(fi.querySelector('button'), async () => {
        const wa = fi.wa.value.trim();
        const { error } = await sb.rpc('regler_contact_international', { p_marchand: m.id, p_whatsapp: wa ? normTel(wa, 'TG') : null });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast('Contact enregistré'); recharger();
      });
    });
  }

  async function vueRepresentant(id) {
    const jours = etat.periodeEntreprise ?? 30;
    const { data: t, error } = await sb.rpc('tableau_entreprise', { p_marchand: id, p_jours: jours || null });
    if (error) { vue.innerHTML = `<div class="carte vide">${esc(msgErreur(error))}</div>`; return; }
    const lien = t.mon_lien ? lienRep(t.boutique.slug, t.mon_lien) : `${cfg.urlSite}/#/boutique/${t.boutique.slug}`;
    vue.innerHTML = `
      <div class="ev-tete"><div><h1>${esc(t.boutique.nom)}</h1><p class="discret">Espace représentant</p></div></div>
      <div class="carte"><h2>Votre lien personnel</h2>
        <p class="discret">Les commandes passées sur Import Public depuis ce lien vous sont attribuées.</p>
        <div class="ls-url"><code>${esc(lien)}</code><button type="button" class="btn btn-second btn-petit" id="rep-copier">Copier</button>
          <a class="btn btn-ok btn-petit" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Découvrez ' + t.boutique.nom + ' : ' + lien)}">Partager sur WhatsApp</a></div></div>
      <div class="carte"><h2>Articles à partager</h2><p class="discret">Chaque partage contient votre lien : les commandes vous sont attribuées.</p>
        <div class="grille-ev" id="rep-articles"><p class="discret">Chargement…</p></div></div>
      ${htmlPeriodes()}${htmlTableauVentes(t, false)}${htmlDeclarer([], true)}`;
    document.getElementById('rep-copier').addEventListener('click', () => copier(lien));
    const { data: arts } = await sb.from('offres').select('id,titre,accroche,prix,image_url,images').eq('groupeur_id', id).eq('statut', 'active').order('created_at', { ascending: false });
    const za = document.getElementById('rep-articles');
    za.innerHTML = (arts || []).map((o) => `<div class="carte ev-art">${o.image_url ? `<img src="${esc(urlImageCampagne(o.image_url))}" alt="">` : ''}
      <div><b>${esc(o.titre)}</b><p>${fcfa(o.prix)}</p><div class="boutons"><button class="btn btn-ok btn-petit" data-partager="${o.id}">Partager</button>
        <button class="btn btn-second btn-petit" data-copier-art="${o.id}">Copier</button></div></div></div>`).join('') || '<p class="discret">Aucun article en vente pour le moment.</p>';
    const urlRep = (o) => lienArticlePublic(o.id, t.mon_lien);
    za.querySelectorAll('[data-partager]').forEach((b) => b.addEventListener('click', () => { const o = arts.find((x) => x.id === b.dataset.partager); partagerArticle(o, urlRep(o), t.boutique.nom); }));
    za.querySelectorAll('[data-copier-art]').forEach((b) => b.addEventListener('click', () => { const o = arts.find((x) => x.id === b.dataset.copierArt); copierPartageArticle(o, urlRep(o), t.boutique.nom); }));
    brancherVentes(id, () => vueRepresentant(id));
  }

  function guideDemarrage(e, m) {
    const brouillons = e.offres.filter((o) => o.statut === 'brouillon').length;
    const enVente = e.offres.filter((o) => o.statut === 'active').length;
    const etape = (fait, titre, texte, lien, bouton) => `<li class="${fait ? 'fait' : ''}"><span class="guide-puce">${fait ? '✓' : ''}</span>
      <div><b>${titre}</b><p class="discret">${texte}</p>${fait ? '' : `<a class="btn btn-petit" href="${lien}">${bouton}</a>`}</div></li>`;
    return `<div class="carte guide-demarrage"><h2>Bienvenue ! Votre boutique en 3 étapes</h2><ol>
      ${etape(!brouillons && enVente > 0, 'Fixez vos prix et publiez', brouillons ? `${brouillons} article${brouillons > 1 ? 's sont prêts' : ' est prêt'} : il ne manque que le prix.` : 'Vos articles sont en vente.', `#/espace-vendeur/${m.id}/articles`, 'Publier mes articles')}
      ${etape(enVente > 0 && false, 'Partagez sur WhatsApp', 'Touchez « Partager » sur un article : photo et texte sont prêts pour vos statuts et vos groupes.', `#/espace-vendeur/${m.id}/articles`, 'Partager mes articles')}
      ${etape(false, 'Ajoutez votre équipe', 'Secrétaire, associé, représentants par pays : envoyez-leur un lien d\'invitation sur WhatsApp.', `#/espace-vendeur/${m.id}/equipe`, 'Ajouter mon équipe')}
    </ol></div>`;
  }

  function tableau(zone, e, m) {
    const s = e.stats;
    const url = lienBoutique(m);
    zone.innerHTML = `
      <div class="tuiles">
        <div class="tuile vert"><b>${fcfa(s.encaisse)}</b><span>Paiements validés</span></div>
        <div class="tuile bleu"><b>${s.commandes}</b><span>Commandes</span></div>
        <div class="tuile bleu"><b>${s.clients}</b><span>Clients</span></div>
        <div class="tuile orange"><b>${m.type === 'groupeur' ? e.campagnes.filter((c) => c.statut !== 'brouillon').length : e.offres.filter((o) => o.statut === 'active').length}</b>
          <span>${m.type === 'groupeur' ? 'Groupages publiés' : 'Articles en vente'}</span></div>
      </div>
      ${m.formule === 'entreprise' ? guideDemarrage(e, m) : ''}
      <div id="zone-stats"></div>
      ${m.identite_statut && m.identite_statut !== 'verifiee' ? `<div class="alerte alerte-info">${m.identite_statut === 'en_attente' ? 'Votre pièce d\'identité est en cours de vérification.' : `Avant votre premier versement, vérifiez votre identité : <a href="#/espace-vendeur/${m.id}/gains">c'est ici, en 2 minutes</a>.`}</div>` : ''}
      <div class="carte"><h2>Votre lien de boutique</h2>
        <p class="discret">Partagez-le sur vos statuts et dans vos groupes : vos clients voient tous vos ${m.type === 'groupeur' ? 'groupages' : 'articles'} au même endroit.</p>
        <div class="ls-url"><code>${esc(url)}</code><button type="button" class="btn btn-second btn-petit" id="ev-copier">Copier</button>
          <a class="btn btn-ok btn-petit" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Découvrez ma boutique sur Import Public : ' + url)}">Partager sur WhatsApp</a></div></div>
      <div class="carte"><h2>À savoir</h2><ul class="liste-avantages">
        <li>Vos clients paient Import Public. Nous vérifions chaque paiement et vous reversons l'argent : suivez tout dans « Mes gains ».</li>
        <li>Import Public envoie automatiquement les messages à vos clients à chaque étape et gère le service client.</li>
        <li>Les questions sur vos produits vous sont transmises : répondez rapidement, c'est ce qui fait vendre.</li></ul></div>`;
    document.getElementById('ev-copier').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); toast('Lien copié'); } catch { prompt('Copiez le lien :', url); }
    });
    statsVentes(document.getElementById('zone-stats'), m);
  }

  // Tableau des ventes : chiffre, classement des articles, articles qui ne bougent pas, d'où vient l'argent
  async function statsVentes(z, m) {
    const jours = etat.periodeVentes ?? 30;
    const { data: t, error } = await sb.rpc('stats_ventes_marchand', { p_marchand: m.id, p_jours: jours || null });
    if (error || !t) { z.innerHTML = ''; return; }
    const max = Math.max(1, ...t.par_article.map((a) => Number(a.montant)));
    const lienArt = (a) => a.article_id ? (a.genre === 'article' ? `#/article/${a.article_id}` : `#/campagne/${a.article_id}`) : null;
    z.innerHTML = `<div class="carte stats-ventes"><div class="stats-tete"><h2>Mes ventes</h2>
        <div class="filtres">${[[7, '7 jours'], [30, '30 jours'], [90, '3 mois'], [0, 'Tout']].map(([j, l]) => `<button type="button" class="filtre${jours === j ? ' actif' : ''}" data-pv="${j}">${l}</button>`).join('')}</div></div>
      <div class="tuiles">
        <div class="tuile vert"><b>${fcfa(t.chiffre)}</b><span>Chiffre d'affaires</span></div>
        <div class="tuile bleu"><b>${t.ventes}</b><span>Ventes (${t.pieces} pièce${t.pieces > 1 ? 's' : ''})</span></div>
        <div class="tuile bleu"><b>${fcfa(t.panier_moyen)}</b><span>Panier moyen</span></div>
        <div class="tuile orange"><b>${fcfa(t.pour_vous)}</b><span>Pour vous</span></div></div>
      ${t.par_article.length ? `<h3>Ce qui se vend le plus</h3><div class="barres-ventes">${t.par_article.slice(0, 10).map((a) => `<div class="barre-ligne">
          <span class="barre-titre">${lienArt(a) ? `<a href="${lienArt(a)}">${esc(a.titre || 'Article')}</a>` : esc(a.titre || 'Article')}</span>
          <span class="barre"><span style="width:${Math.max(3, Math.round(Number(a.montant) / max * 100))}%"></span></span>
          <span class="barre-val">${fcfa(a.montant)} · ${a.pieces} pce</span></div>`).join('')}</div>
        ${t.par_article.length > 1 ? `<p class="discret">Le moins vendu sur la période : <b>${esc(t.par_article[t.par_article.length - 1].titre || '')}</b>.</p>` : ''}`
        : '<p class="discret">Aucune vente sur la période. Partagez vos articles sur WhatsApp pour lancer les ventes.</p>'}
      ${t.stagnants.length ? `<h3>Articles qui ne bougent pas</h3><p class="discret">En vente depuis plus de ${t.stagnants_jours} jours sans aucune vente sur cette durée. Essayez : baisser un peu le prix, changer la photo principale, ou le partager à nouveau sur vos statuts.</p>
        <ul class="liste-stagnants">${t.stagnants.map((o) => `<li><a href="#/article/${o.id}">${esc(o.titre)}</a> · ${fcfa(o.prix)} · ${o.derniere_vente ? 'dernière vente le ' + esc(date(o.derniere_vente)) : 'jamais vendu'}</li>`).join('')}</ul>` : ''}
      ${(t.sources.representants > 0 || t.sources.declarees > 0) ? `<h3>D'où vient l'argent</h3><p>Boutique : <b>${fcfa(t.sources.boutique)}</b> · Représentants : <b>${fcfa(t.sources.representants)}</b> · Ventes déclarées hors plateforme : <b>${fcfa(t.sources.declarees)}</b></p>` : ''}
    </div>`;
    z.querySelectorAll('[data-pv]').forEach((b) => b.addEventListener('click', () => { etat.periodeVentes = Number(b.dataset.pv); statsVentes(z, m); }));
  }

  function commandes(zone, e, m, recharger) {
    const liste = e.commandes;
    if (!liste.length) { zone.innerHTML = '<div class="carte vide">Aucune commande pour l\'instant. Partagez votre lien de boutique !</div>'; return; }
    zone.innerHTML = liste.map((c) => {
      const actions = [];
      if (c.type === 'article' && c.statut === 'nouvelle') actions.push(`<button class="btn btn-ok btn-petit" data-a="confirmer" data-id="${c.id}">Disponible : confirmer</button>`,
        `<button class="btn btn-second btn-petit" data-a="indisponible" data-id="${c.id}">Indisponible</button>`);
      if (c.type === 'article' && (c.statut === 'payee' || (m.paiement_reception && ['devis_envoye', 'acceptee'].includes(c.statut)))) actions.push(`<button class="btn btn-second btn-petit" data-a="pret" data-id="${c.id}">Article prêt</button>`);
      if (c.type === 'article' && c.statut === 'arrivee' && c.paye) actions.push(`<button class="btn btn-ok btn-petit" data-a="livree" data-id="${c.id}">Remis au client</button>`);
      return `<div class="carte ev-cmd">
        <div class="ev-cmd-tete"><b>${esc(c.produit)}</b>${badge(c.statut)}</div>
        <p class="discret">${c.quantite} pièce${c.quantite > 1 ? 's' : ''}${c.variante ? ' · ' + esc(typeof c.variante === 'string' ? c.variante : Object.values(c.variante || {}).join(', ')) : ''} · ${fcfa(c.montant)} · ${esc(date(c.date))}</p>
        <p>${esc(c.client || 'Client')} · <a href="${esc(waLien(c.telephone || '', 'Bonjour ' + (c.client || '').split(' ')[0] + ', '))}" target="_blank" rel="noopener">${esc(c.telephone || '')}</a></p>
        ${c.type === 'article' && m.paiement_reception && !c.paye && ['devis_envoye', 'acceptee', 'arrivee'].includes(c.statut) ? '<p class="discret">Paiement au retrait : le client paiera par Mobile Money au point de retrait, l\'article lui sera remis une fois le paiement confirmé.</p>' : ''}
        ${c.declare ? `<div class="alerte alerte-info">Le client a déclaré avoir payé · référence <b>${esc(c.declare)}</b>. Import Public vérifie et vous prévient.</div>` : ''}
        ${c.paye ? `<p class="discret">✓ Payé : ${fcfa(c.paye)}${c.type === 'article' ? (c.statut === 'livree' ? ' · reversé avec votre prochain versement' : ' · l\'argent vous est reversé après la remise') : ' · reversé à la clôture du groupage'}</p>` : ''}
        <div class="boutons">${actions.join('')}</div></div>`;
    }).join('');
    zone.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.a;
      let motif = null;
      if (a === 'indisponible') { motif = prompt('Motif (le client le verra) :', 'Article plus disponible pour le moment'); if (motif === null) return; }
      if (a === 'livree' && !confirm('Confirmer que le client a bien reçu son article ?')) return;
      occupe(b, async () => {
        const { error } = await sb.rpc('marchand_traiter_demande', { p_demande: b.dataset.id, p_action: a, p_montant: null, p_motif: motif });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast({ confirmer: 'Commande confirmée : le client reçoit les instructions de paiement', indisponible: 'Commande annulée, le client est prévenu',
          pret: 'Le client est prévenu que son article est prêt', livree: 'Commande terminée' }[a]);
        recharger();
      });
    }));
  }

  // ---------- Articles (vendeurs) ----------
  function articles(zone, e, m, recharger) {
    const brouillons = e.offres.filter((o) => o.statut === 'brouillon');
    const urlArt = (o) => lienArticlePublic(o.id);
    zone.innerHTML = `${brouillons.length ? `<div class="alerte alerte-info"><b>${brouillons.length} article${brouillons.length > 1 ? 's' : ''} prêt${brouillons.length > 1 ? 's' : ''} à publier.</b>
        Indiquez votre prix et touchez « Publier » : l'article apparaît aussitôt dans « Disponible tout de suite ». Pour changer le texte ou les photos, touchez « Modifier ».</div>` : ''}
      <button class="btn" id="ev-nouvel">+ Ajouter un article</button>
      <div id="ev-form"></div>
      <div class="grille-ev">${e.offres.map((o) => `<div class="carte ev-art">
        ${o.image ? `<img src="${esc(urlImageCampagne(o.image))}" alt="">` : ''}
        <div><b>${esc(o.titre)}</b>
        ${o.statut === 'brouillon' ? `<p class="discret">Brouillon, pas encore visible</p>
          <div class="pub-rapide"><input type="number" min="100" step="50" inputmode="numeric" placeholder="Votre prix (F CFA)" data-prix-rapide="${o.id}" value="${Number(o.prix) > 100 ? o.prix : ''}">
            <button class="btn btn-ok btn-petit" data-publier="${o.id}">Publier</button></div>`
          : `<p>${fcfa(o.prix)} · ${esc({ active: 'En vente', epuisee: 'Épuisé', archivee: 'Archivé' }[o.statut] || o.statut)}</p>`}
        <div class="boutons">${o.statut === 'active' ? `<button class="btn btn-ok btn-petit" data-partager="${o.id}">Partager</button>
            <button class="btn btn-second btn-petit" data-copier-art="${o.id}">Copier le message</button>` : ''}
          <button class="btn btn-lien btn-petit" data-modif="${o.id}">Modifier</button></div></div></div>`).join('') || '<div class="carte vide">Aucun article. Ajoutez votre premier article.</div>'}</div>`;
    const parId = (id) => e.offres.find((x) => x.id === id);
    zone.querySelectorAll('[data-publier]').forEach((b) => b.addEventListener('click', () => {
      const champ = zone.querySelector(`[data-prix-rapide="${b.dataset.publier}"]`);
      const prix = Number(champ.value);
      if (!prix || prix < 100) { toast('Indiquez votre prix de vente en F CFA', 'ko'); champ.focus(); return; }
      occupe(b, async () => {
        const { error } = await sb.from('offres').update({ prix, statut: 'active' }).eq('id', b.dataset.publier);
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast('Article publié ! Partagez-le maintenant sur WhatsApp.'); recharger();
      });
    }));
    zone.querySelectorAll('[data-partager]').forEach((b) => b.addEventListener('click', () => { const o = parId(b.dataset.partager); partagerArticle(o, urlArt(o), nomM(m)); }));
    zone.querySelectorAll('[data-copier-art]').forEach((b) => b.addEventListener('click', () => { const o = parId(b.dataset.copierArt); copierPartageArticle(o, urlArt(o), nomM(m)); }));
    const ouvrir = async (oid) => {
      const o = oid ? (await sb.from('offres').select('*').eq('id', oid).single()).data : { statut: 'active' };
      const f = document.getElementById('ev-form');
      f.innerHTML = `<form class="carte" id="form-art"><h2>${oid ? 'Modifier l\'article' : 'Nouvel article'}</h2>
        <label>Nom de l'article</label><input name="titre" required maxlength="90" value="${esc(o.titre || '')}">
        <label>Phrase d'accroche (facultatif)</label><input name="accroche" maxlength="120" value="${esc(o.accroche || '')}">
        <div class="rangee"><div><label>Prix (F CFA)</label><input name="prix" type="number" min="100" required value="${esc(o.prix || '')}"></div>
          <div><label>Catégorie</label><input name="categorie" maxlength="40" value="${esc(o.categorie || m.categorie || '')}"></div></div>
        <label>Description</label><textarea name="description" rows="4">${esc(o.description || '')}</textarea>
        <label>Taille du colis (pour le transport vers les autres villes)</label><select name="taille">${[['petit', 'Petit (tient dans un sac à dos)'], ['moyen', 'Moyen (carton moyen)'], ['grand', 'Grand (gros carton)']].map(([v, l]) => `<option value="${v}"${(o.taille || 'petit') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <label>Délai de mise à disposition</label><select name="delai">${[[2, 'Sous 2 h'], [24, 'Sous 24 h'], [48, 'Sous 48 h'], [72, 'Sous 3 jours']].map(([v, l]) => `<option value="${v}"${Number(o.delai_heures || 24) === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <label>Photos</label><input name="photos" type="file" accept="image/*" multiple>
        ${(o.images || []).length ? `<p class="discret">${o.images.length} photo(s) déjà en ligne. Ajoutez-en pour les remplacer.</p>` : ''}
        <label class="case"><input type="checkbox" name="avant" ${o.mise_en_avant ? 'checked' : ''}> Afficher en tête de « Disponible tout de suite » (formules Pro et Premium)</label>
        <label>Statut</label><select name="statut">${[['active', 'En vente'], ['epuisee', 'Épuisé'], ['brouillon', 'Brouillon (caché)'], ['archivee', 'Archivé']].map(([v, l]) => `<option value="${v}"${o.statut === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <div class="boutons" style="margin-top:12px"><button class="btn">Enregistrer</button><button type="button" class="btn btn-lien" id="art-annuler">Annuler</button></div></form>`;
      f.scrollIntoView({ behavior: 'smooth' });
      document.getElementById('art-annuler').addEventListener('click', () => { f.innerHTML = ''; });
      document.getElementById('form-art').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = ev.target;
        occupe(fd.querySelector('button'), async () => {
          let images = o.images || [];
          const fichiers = Array.from(fd.photos.files).slice(0, 5);
          if (fichiers.length) {
            images = [];
            for (const fi of fichiers) {
              const x = await envoyerFichier(fi, `marchands/${etat.session.user.id}`);
              const r = await sb.storage.from('campagnes').upload(x.chemin, x.blob, { contentType: x.type });
              if (r.error) { toast(msgErreur(r.error), 'ko'); return; }
              images.push(x.chemin);
            }
          }
          if (fd.statut.value === 'active' && !images.length) { toast('Ajoutez au moins une photo avant de mettre en vente', 'ko'); return; }
          const ligne = { titre: fd.titre.value.trim(), accroche: fd.accroche.value.trim() || null, prix: Number(fd.prix.value), categorie: fd.categorie.value.trim() || null,
            description: fd.description.value.trim() || null, delai_heures: Number(fd.delai.value), taille: fd.taille.value, statut: fd.statut.value, images, image_url: images[0] || null, mise_en_avant: fd.avant.checked };
          const r = oid ? await sb.from('offres').update(ligne).eq('id', oid) : await sb.from('offres').insert({ ...ligne, groupeur_id: m.id });
          if (r.error) { toast(msgErreur(r.error), 'ko'); return; }
          toast('Article enregistré'); recharger();
        });
      });
    };
    document.getElementById('ev-nouvel').addEventListener('click', () => ouvrir(null));
    zone.querySelectorAll('[data-modif]').forEach((b) => b.addEventListener('click', () => ouvrir(b.dataset.modif)));
  }

  // ---------- Campagnes (groupeurs) ----------
  function campagnes(zone, e, m, recharger) {
    zone.innerHTML = `<button class="btn" id="ev-nouvelle">+ Proposer un groupage</button>
      <p class="discret">Vous remplissez la fiche, Import Public la vérifie et la publie (en général sous 24 h). Ensuite le prix et le quota ne changent plus.</p>
      <div id="ev-form"></div>
      ${e.campagnes.map((c) => `<div class="carte ev-camp">
        <div class="ev-cmd-tete"><b>${esc(c.titre)}</b>${c.statut === 'brouillon' ? '<span class="badge badge-alerte">En attente de validation</span>' : badge(c.statut)}</div>
        <p class="discret">${fcfa(c.prix)} ${c.type_prix === 'TTC' ? 'tout compris' : 'hors taxes'} · quota ${c.quota} · ${c.reserve} réservé(s), ${c.paye} payé(s) · clôture ${esc(date(c.cloture))}</p>
        <div class="boutons">${c.statut === 'brouillon' ? `<button class="btn btn-second btn-petit" data-modif="${c.id}">Modifier</button>` : `<a class="btn btn-second btn-petit" href="#/campagne/${c.id}">Voir la page</a>
          <button class="btn btn-petit" data-etapes="${c.id}">Étapes du groupage</button>`}</div>
        <div class="ev-etapes" id="et-${c.id}"></div></div>`).join('') || '<div class="carte vide">Aucun groupage. Proposez le premier !</div>'}`;
    const ouvrir = async (cid) => {
      const c = cid ? (await sb.from('campagnes').select('*').eq('id', cid).single()).data : { type_prix: 'HT', mode_transport: 'aerien' };
      const local = (iso) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
      const f = document.getElementById('ev-form');
      f.innerHTML = `<form class="carte" id="form-camp"><h2>${cid ? 'Modifier le groupage' : 'Proposer un groupage'}</h2>
        <label>Produit</label><input name="titre" required maxlength="100" value="${esc(c.titre || '')}">
        <label>Description (caractéristiques, tailles, couleurs…)</label><textarea name="description" rows="4">${esc(c.description || '')}</textarea>
        <div class="rangee"><div><label>Prix par pièce (F CFA)</label><input name="prix" type="number" min="100" required value="${esc(c.prix_unitaire || '')}"></div>
          <div><label>Quota (pièces minimum)</label><input name="quota" type="number" min="1" required value="${esc(c.quota || '')}"></div></div>
        <label>Votre coût par pièce (achat + transport jusqu'à Lomé), en F CFA</label><input name="cout" type="number" min="0" required value="${esc(c.cout_unitaire ?? '')}">
        <p class="aide">Import Public retient ${Number(m.taux_commission || 10)} % de votre marge (prix de vente moins ce coût). Joignez si possible la capture de la commande fournisseur dans la description.</p>
        <div class="rangee"><div><label>Type de prix</label><select name="tp"><option value="HT"${c.type_prix !== 'TTC' ? ' selected' : ''}>Hors taxes (douane à l'arrivée)</option><option value="TTC"${c.type_prix === 'TTC' ? ' selected' : ''}>Tout compris</option></select></div>
          <div><label>Transport</label><select name="mode">${[['aerien', 'Aérien'], ['maritime', 'Maritime']].map(([v, l]) => `<option value="${v}"${c.mode_transport === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>
        <label>Taille du colis par pièce (pour le transport vers les autres villes)</label><select name="taille">${[['petit', 'Petit (tient dans un sac à dos)'], ['moyen', 'Moyen (carton moyen)'], ['grand', 'Grand (gros carton)']].map(([v, l]) => `<option value="${v}"${(c.taille || 'petit') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <label>Date de clôture des commandes</label><input name="cloture" type="datetime-local" required value="${local(c.date_cloture)}">
        <label>Photo du produit</label><input name="photo" type="file" accept="image/*" ${cid ? '' : 'required'}>
        <div class="boutons" style="margin-top:12px"><button class="btn">${cid ? 'Enregistrer' : 'Envoyer pour validation'}</button><button type="button" class="btn btn-lien" id="c-annuler">Annuler</button></div></form>`;
      f.scrollIntoView({ behavior: 'smooth' });
      document.getElementById('c-annuler').addEventListener('click', () => { f.innerHTML = ''; });
      document.getElementById('form-camp').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = ev.target;
        occupe(fd.querySelector('button'), async () => {
          let image = c.image_url || null;
          if (fd.photo.files[0]) {
            const x = await envoyerFichier(fd.photo.files[0], `marchands/${etat.session.user.id}`);
            const r = await sb.storage.from('campagnes').upload(x.chemin, x.blob, { contentType: x.type });
            if (r.error) { toast(msgErreur(r.error), 'ko'); return; }
            image = x.chemin;
          }
          if (Number(fd.cout.value) >= Number(fd.prix.value)) { toast('Le coût doit être inférieur au prix de vente', 'ko'); return; }
          const ligne = { titre: fd.titre.value.trim(), description: fd.description.value.trim() || null, prix_unitaire: Number(fd.prix.value), quota: Number(fd.quota.value), cout_unitaire: Number(fd.cout.value),
            type_prix: fd.tp.value, mode_transport: fd.mode.value, taille: fd.taille.value, date_cloture: new Date(fd.cloture.value).toISOString(), image_url: image, images: image ? [image] : [] };
          const r = cid ? await sb.from('campagnes').update(ligne).eq('id', cid) : await sb.from('campagnes').insert({ ...ligne, groupeur_id: m.id, statut: 'brouillon' });
          if (r.error) { toast(msgErreur(r.error), 'ko'); return; }
          toast(cid ? 'Groupage modifié' : 'Groupage envoyé : Import Public le vérifie et le publie'); recharger();
        });
      });
    };
    document.getElementById('ev-nouvelle').addEventListener('click', () => ouvrir(null));
    zone.querySelectorAll('[data-modif]').forEach((b) => b.addEventListener('click', () => ouvrir(b.dataset.modif)));
    zone.querySelectorAll('[data-etapes]').forEach((b) => b.addEventListener('click', async () => {
      const cid = b.dataset.etapes;
      const box = document.getElementById('et-' + cid);
      const { data: faites } = await sb.from('operations_campagne').select('etape,fait_le').eq('campagne_id', cid);
      const ok = Object.fromEntries((faites || []).map((x) => [x.etape, x]));
      box.innerHTML = `<p class="discret">Cochez chaque étape quand elle est faite : vos clients sont prévenus automatiquement.</p>` +
        ETAPES_GROUPAGE.map(([k, l]) => `<label class="ev-etape"><input type="checkbox" data-et="${k}" ${ok[k] ? 'checked disabled' : ''}> ${esc(l)}${ok[k] ? ' · ' + esc(date(ok[k].fait_le)) : ''}</label>`).join('');
      box.querySelectorAll('[data-et]').forEach((x) => x.addEventListener('change', () => {
        if (!confirm('Confirmer l\'étape « ' + ETAPES_GROUPAGE.find((y) => y[0] === x.dataset.et)[1] + ' » ? Les clients seront prévenus.')) { x.checked = false; return; }
        occupe(x, async () => {
          const { error } = await sb.from('operations_campagne').insert({ campagne_id: cid, etape: x.dataset.et });
          if (error) { x.checked = false; toast(msgErreur(error), 'ko'); return; }
          toast('Étape enregistrée'); x.disabled = true;
        });
      }));
    }));
  }

  const LIB_VENTE = { en_attente: 'En attente', disponible: 'À vous verser', verse: 'Versé', a_encaisser: 'Commission due', encaisse: 'Réglé', annulee: 'Annulée' };
  async function gains(zone, m) {
    const { data: g, error } = await sb.rpc('gains_marchand', { p_marchand: m.id });
    if (error) { zone.innerHTML = `<div class="carte vide">${esc(msgErreur(error))}</div>`; return; }
    const groupeur = m.type === 'groupeur';
    const lien = ((etat.groupeur && etat.groupeur.lien_paiement_general) || '').trim();
    const { data: idt } = await sb.rpc('identite_marchand', { p_marchand: m.id });
    const blocIdentite = !idt || idt.statut === 'verifiee' ? '' : idt.statut === 'en_attente'
      ? '<div class="alerte alerte-info">Votre pièce d\'identité est en cours de vérification. Vous serez prévenu dès que c\'est fait.</div>'
      : `<form class="carte" id="form-identite"><h2>Vérifiez votre identité pour recevoir votre argent</h2>
        ${idt.statut === 'refusee' ? `<div class="alerte alerte-alerte">Pièce refusée : ${esc(idt.motif || '')}. Merci d'envoyer de nouvelles photos.</div>` : ''}
        <p class="discret">Obligatoire avant le premier versement, pour la sécurité de vos clients et de vos gains. Votre pièce n'est jamais montrée aux clients.</p>
        <label for="i-type">Type de pièce</label>
        <select id="i-type" required><option value="">Choisissez…</option><option value="cni">Carte nationale d'identité (recto et verso)</option><option value="permis">Permis de conduire (recto et verso)</option>
          <option value="passeport">Passeport (page avec la photo)</option><option value="electeur">Carte d'électeur (face avec la photo)</option></select>
        <label for="i-recto" id="l-recto">Photo de la pièce</label><input id="i-recto" type="file" accept="image/*" required>
        <div id="z-verso" hidden><label for="i-verso" id="l-verso">Photo du verso</label><input id="i-verso" type="file" accept="image/*"></div>
        <label for="i-selfie">Photo de vous tenant votre pièce</label><input id="i-selfie" type="file" accept="image/*" capture="user" required>
        <button class="btn btn-large" style="margin-top:14px">Envoyer pour vérification</button></form>`;
    zone.innerHTML = blocIdentite + `
      <div class="tuiles">
        <div class="tuile orange"><b>${fcfa(g.en_attente)}</b><span>${groupeur ? 'En attente de la clôture' : 'En attente de la remise'}</span></div>
        <div class="tuile vert"><b>${fcfa(g.disponible)}</b><span>À vous verser</span></div>
        <div class="tuile bleu"><b>${fcfa(g.verse)}</b><span>Déjà versé</span></div>
        ${groupeur ? `<div class="tuile"><b>${fcfa(g.commission)}</b><span>Commission Import Public</span></div>` : ''}
      </div>
      ${blocRetrait(g, m)}
      ${g.a_encaisser > 0 ? `<div class="alerte alerte-alerte">Commission due sur vos ventes payées en espèces : <b>${fcfa(g.a_encaisser)}</b>. Réglez-la sur ${lien ? `<a href="${esc(lien)}" target="_blank" rel="noopener">notre lien de paiement</a>` : 'notre lien de paiement'} puis envoyez-nous la référence.</div>` : ''}
      ${!groupeur ? `<div class="carte"><h2>Mon abonnement</h2>
        <p>Formule <b>${esc((g.formule && g.formule.nom) || 'Essai gratuit')}</b> · ${g.abonnement_jusqu_au ? 'jusqu\'au <b>' + esc(date(g.abonnement_jusqu_au)) + '</b>' : ''}
          ${g.a_jour ? '' : ' · <span class="badge badge-ko">Articles masqués : renouvelez</span>'}</p>
        <div class="grille-ev">${(g.formules || []).map((f) => `<div class="carte formule"><b>${esc(f.nom)}</b><p class="formule-prix">${fcfa(f.prix)} <small>/ mois</small></p>
          <ul class="liste-avantages"><li>${f.max_articles ? 'Jusqu\'à ' + f.max_articles + ' articles' : 'Articles illimités'}</li>
          <li>${f.mises_en_avant ? f.mises_en_avant + ' articles affichés en tête de « Disponible »' : 'Pas de mise en avant'}</li></ul></div>`).join('')}</div>
        <p class="aide">Pour payer ou changer de formule : réglez le montant sur ${lien ? `<a href="${esc(lien)}" target="_blank" rel="noopener">notre lien de paiement</a>` : 'notre lien de paiement'} en indiquant « Abonnement ${esc(nomM(m))} », puis envoyez-nous la référence dans la messagerie.</p></div>`
        : `<div class="carte"><p class="discret">Import Public garde l'argent de vos clients jusqu'à la clôture du groupage, puis vous le verse en retenant <b>${Number(m.taux_commission || 10)} % de votre marge</b> (prix de vente moins votre coût déclaré).</p></div>`}
      <div class="carte"><h2>Détail des ventes</h2>${g.ventes.length ? `<table class="tableau"><thead><tr><th>Vente</th><th>Montant</th>${groupeur ? '<th>Commission</th>' : ''}<th>Pour vous</th><th>Statut</th></tr></thead><tbody>
        ${g.ventes.map((v) => `<tr><td>${esc(v.produit || '')}${Number(v.montant) === 0 ? ' <small class="discret">(solde après un retrait)</small>' : ''}<br><small class="discret">${esc(date(v.cree_le))}${v.mode === 'reception' ? ' · espèces' : ''}</small></td><td>${fcfa(v.montant)}</td>
          ${groupeur ? `<td>${fcfa(v.commission)}<br><small class="discret">${Number(v.taux)} % de ${fcfa(v.marge)}</small></td>` : ''}<td>${fcfa(v.net)}</td><td>${esc(LIB_VENTE[v.statut] || v.statut)}</td></tr>`).join('')}</tbody></table>`
        : '<p class="discret">Aucune vente pour l\'instant.</p>'}</div>
      ${(g.retraits || []).length ? `<div class="carte"><h2>Mes demandes de retrait</h2>${g.retraits.map((r) => `<p>${esc(date(r.cree_le))} · <b>${fcfa(r.montant)}</b> vers ${r.operateur === 'tmoney' ? 'T-Money' : 'Flooz'} ${esc(r.numero)} ·
          ${r.statut === 'demande' ? '<span class="badge badge-alerte">En cours</span>' : r.statut === 'paye' ? `<span class="badge badge-ok">Payé</span>${r.frais ? ' · ' + fcfa(r.montant - r.frais) + ' reçus (frais ' + fcfa(r.frais) + ')' : ''}${r.reference ? ' · réf. ' + esc(r.reference) : ''}` : `<span class="badge badge-ko">Non effectué</span> ${esc(r.motif || '')}`}</p>`).join('')}</div>` : ''}
      ${g.reglements.length ? `<div class="carte"><h2>Versements et règlements</h2>${g.reglements.map((r) => `<p>${esc(date(r.cree_le))} · ${r.sens === 'versement' ? 'Versé à vous' : r.sens === 'abonnement' ? 'Abonnement ' + esc(r.note || '') : 'Commission réglée'} · <b>${fcfa(r.montant)}</b>${r.reference ? ' · réf. ' + esc(r.reference) : ''}</p>`).join('')}</div>` : ''}`;
  }

  function blocRetrait(g, m) {
    const enCours = (g.retraits || []).find((r) => r.statut === 'demande');
    if (enCours) return `<div class="carte"><h2>Retrait en cours</h2><p>Demande de <b>${fcfa(enCours.montant)}</b> vers ${enCours.operateur === 'tmoney' ? 'T-Money' : 'Flooz'} ${esc(enCours.numero)}, envoyée le ${esc(date(enCours.cree_le))}.
        Nous la traitons sous 48 h ouvrées ; vous recevez un message dès que l'argent est envoyé.</p>
      <button type="button" class="btn btn-lien btn-petit" data-annuler-retrait="${enCours.id}">Annuler la demande</button></div>`;
    const min = Number(g.retrait_minimum || 2000);
    if (!(g.disponible > 0)) return '';
    const pct = Number(g.retrait_frais_pct || 0);
    const num = m.numero_marchand_tmoney || m.numero_marchand_flooz || '';
    return `<form class="carte" id="form-retrait"><h2>Retirer mon argent</h2>
      ${g.disponible < min ? `<p class="discret">Vous avez <b>${fcfa(g.disponible)}</b> disponibles. Le retrait est possible à partir de ${fcfa(min)} ; en dessous, il vous est versé automatiquement en fin de mois.</p>` : `
      <div class="rangee"><div><label>Montant à retirer (F CFA)</label><input name="montant" type="number" min="${min}" max="${g.disponible}" step="1" value="${g.disponible}" required></div>
        <div><label>Recevoir sur</label><select name="op"><option value="tmoney"${m.numero_marchand_flooz && !m.numero_marchand_tmoney ? '' : ' selected'}>T-Money</option><option value="flooz"${m.numero_marchand_flooz && !m.numero_marchand_tmoney ? ' selected' : ''}>Flooz</option></select></div>
        <div><label>Numéro</label><input name="num" type="tel" value="${esc(num)}" required></div></div>
      <p class="aide">Minimum ${fcfa(min)} · traité sous 48 h ouvrées · les frais de transfert Mobile Money sont déduits du montant envoyé${pct > 0 ? ` (environ ${pct} %)` : ''}.</p>
      <button class="btn btn-large">Demander le retrait</button>`}</form>`;
  }

  function brancherIdentite(m, recharger) {
    const fr = document.getElementById('form-retrait');
    if (fr && fr.montant) fr.addEventListener('submit', (ev) => {
      ev.preventDefault();
      occupe(fr.querySelector('button'), async () => {
        const { error } = await sb.rpc('demander_retrait', { p_marchand: m.id, p_montant: Number(fr.montant.value), p_operateur: fr.op.value, p_numero: fr.num.value.trim() });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast('Demande envoyée : nous la traitons sous 48 h ouvrées'); recharger();
      });
    });
    vue.querySelectorAll('[data-annuler-retrait]').forEach((b) => b.addEventListener('click', () => {
      if (!confirm('Annuler cette demande de retrait ?')) return;
      occupe(b, async () => { const { error } = await sb.rpc('annuler_retrait', { p_id: b.dataset.annulerRetrait }); if (error) toast(msgErreur(error), 'ko'); else recharger(); });
    }));
    const f = document.getElementById('form-identite');
    if (!f) return;
    const t = document.getElementById('i-type');
    const maj = () => {
      const rv = ['cni', 'permis'].includes(t.value);
      document.getElementById('z-verso').hidden = !rv;
      document.getElementById('i-verso').required = rv;
      document.getElementById('l-recto').textContent = { cni: 'Photo du recto de la carte', permis: 'Photo du recto du permis', passeport: 'Photo de la page du passeport avec votre photo', electeur: 'Photo de la face de la carte avec votre photo' }[t.value] || 'Photo de la pièce';
      document.getElementById('l-verso').textContent = t.value === 'permis' ? 'Photo du verso du permis' : 'Photo du verso de la carte';
    };
    t.addEventListener('change', maj); maj();
    f.addEventListener('submit', (ev) => {
      ev.preventDefault();
      occupe(f.querySelector('button'), async () => {
        const up = async (fi) => {
          if (!fi) return null;
          const x = await envoyerFichier(fi, etat.session.user.id);
          const r = await sb.storage.from('candidatures').upload(x.chemin, x.blob, { contentType: x.type });
          if (r.error) throw r.error;
          return x.chemin;
        };
        const recto = await up(document.getElementById('i-recto').files[0]);
        const verso = ['cni', 'permis'].includes(t.value) ? await up(document.getElementById('i-verso').files[0]) : null;
        const selfie = await up(document.getElementById('i-selfie').files[0]);
        const { error } = await sb.rpc('soumettre_identite', { p_marchand: m.id, p_type: t.value, p_recto: recto, p_verso: verso, p_selfie: selfie });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast('Merci ! Nous vérifions votre pièce et vous prévenons.'); recharger();
      });
    });
  }

  function clients(zone, e) {
    const parClient = {};
    for (const c of e.commandes) {
      const k = c.client_id;
      parClient[k] = parClient[k] || { nom: c.client, tel: c.telephone, n: 0, paye: 0, achats: [] };
      parClient[k].n += 1; parClient[k].paye += Number(c.paye || 0); parClient[k].achats.push(c.produit);
    }
    const liste = Object.values(parClient).sort((a, b) => b.paye - a.paye);
    zone.innerHTML = liste.length ? `<div class="carte"><table class="tableau"><thead><tr><th>Client</th><th>Téléphone</th><th>Commandes</th><th>Payé</th></tr></thead><tbody>
      ${liste.map((c) => `<tr><td>${esc(c.nom || '')}<br><small class="discret">${esc([...new Set(c.achats)].slice(0, 2).join(', '))}</small></td>
        <td><a href="${esc(waLien(c.tel || '', ''))}" target="_blank" rel="noopener">${esc(c.tel || '')}</a></td><td>${c.n}</td><td>${fcfa(c.paye)}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="carte vide">Vos clients apparaîtront ici dès leur première commande.</div>';
  }

  function fiche(zone, m, recharger) {
    zone.innerHTML = `<form class="carte" id="form-fiche"><h2>Ma boutique</h2>
      <label>Nom affiché</label><input name="nom" required value="${esc(nomM(m))}">
      <label>Présentation</label><textarea name="description" rows="3">${esc(m.description || '')}</textarea>
      <div class="rangee"><div><label>Ville</label><input name="ville" value="${esc(m.ville || '')}"></div><div><label>WhatsApp</label><input name="whatsapp" type="tel" value="${esc(m.whatsapp || '')}"></div></div>
      <label>Adresse</label><input name="adresse" value="${esc(m.adresse || '')}">
      <h3>Où vous verser votre argent</h3>
      <label>Lien de paiement</label><input name="lien" value="${esc(m.lien_paiement_general || '')}" placeholder="https://…">
      <div class="rangee"><div><label>T-Money</label><input name="tm" type="tel" value="${esc(m.numero_marchand_tmoney || '')}"></div><div><label>Flooz</label><input name="fl" type="tel" value="${esc(m.numero_marchand_flooz || '')}"></div></div>
      ${m.type === 'vendeur' ? `<label class="case"><input type="checkbox" name="reception" ${m.paiement_reception ? 'checked' : ''}> J'accepte le paiement au retrait : le client voit l'article au point de retrait et paie par Mobile Money à Import Public avant de repartir (jamais d'espèces)</label>` : ''}
      <button class="btn btn-large" style="margin-top:14px">Enregistrer</button></form>`;
    document.getElementById('form-fiche').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const f = ev.target;
      occupe(f.querySelector('button'), async () => {
        let lien = f.lien.value.trim();
        if (lien && !/^https?:\/\//i.test(lien)) lien = 'https://' + lien;
        const { error } = await sb.from('groupeurs').update({
          nom: f.nom.value.trim(), nom_marchand: f.nom.value.trim(), description: f.description.value.trim() || null, ville: f.ville.value.trim() || null,
          whatsapp: f.whatsapp.value.trim() ? normTel(f.whatsapp.value, 'TG') : null, adresse: f.adresse.value.trim() || null, lien_paiement_general: lien || null,
          numero_marchand_tmoney: f.tm.value.trim() || null, numero_marchand_flooz: f.fl.value.trim() || null,
          ...(f.reception ? { paiement_reception: f.reception.checked } : {})
        }).eq('id', m.id);
        if (error) { toast(msgErreur(error), 'ko'); return; }
        delete cacheMarchands[m.id];
        toast('Boutique mise à jour'); recharger();
      });
    });
  }

  // ==================================================================
  // #/boutique/<slug> : boutique publique
  // ==================================================================
  async function vueBoutique(slug) {
    const { data: m } = await sb.from('groupeurs').select('*').eq('slug', slug || '').neq('type', 'plateforme').maybeSingle();
    if (!m || m.statut !== 'actif') { vue.innerHTML = '<div class="carte vide">Cette boutique n\'existe pas ou n\'est plus active.</div>'; return; }
    const [{ data: offres }, { data: camps }] = await Promise.all([
      sb.from('offres').select('id,titre,prix,prix_reference,image_url,statut,accroche').eq('groupeur_id', m.id).in('statut', ['active', 'epuisee']).order('created_at', { ascending: false }),
      sb.from('campagnes').select('id,titre,prix_unitaire,image_url,statut,quota,date_cloture,type_prix').eq('groupeur_id', m.id).neq('statut', 'brouillon').order('created_at', { ascending: false })]);
    vue.innerHTML = `
      <div class="carte boutique-tete">
        <h1>${esc(nomM(m))}</h1>
        <p>${badgeM(m)} ${m.ville ? '· ' + esc(m.ville) : ''}</p>
        ${m.description ? `<p>${esc(m.description)}</p>` : ''}
        <p class="discret">Les commandes, le suivi et le service client passent par Import Public, qui sécurise votre paiement jusqu'à la réception.</p>
      </div>
      <div id="bq-contacts"></div>
      ${(camps || []).length ? `<h2>Achats groupés</h2><div class="grille-ev">${camps.map((c) => `<a class="carte ev-art" href="#/campagne/${c.id}">
        ${c.image_url ? `<img src="${esc(urlImageCampagne(c.image_url))}" alt="">` : ''}<div><b>${esc(c.titre)}</b><p>${fcfa(c.prix_unitaire)} · ${esc(lib(c.statut))}</p></div></a>`).join('')}</div>` : ''}
      ${(offres || []).length ? `<h2>Articles disponibles</h2><div class="grille-ev">${offres.map((o) => `<a class="carte ev-art" href="#/article/${o.id}">
        ${o.image_url ? `<img src="${esc(urlImageCampagne(o.image_url))}" alt="">` : ''}<div><b>${esc(o.titre)}</b><p>${fcfa(o.prix)}${o.statut === 'epuisee' ? ' · Épuisé' : ''}</p></div></a>`).join('')}</div>` : ''}
      ${!(camps || []).length && !(offres || []).length ? '<div class="carte vide">Cette boutique n\'a pas encore d\'article en ligne.</div>' : ''}`;
    // Clients hors du Togo : représentants de la boutique dans leur pays
    const { data: ct } = await sb.rpc('contacts_boutique', { p_marchand: m.id });
    const z = document.getElementById('bq-contacts');
    if (z && ct && (ct.international || (ct.representants || []).length)) {
      const msg = `Bonjour, je vous contacte depuis la boutique ${nomM(m)} sur Import Public.`;
      z.innerHTML = `<div class="carte bq-inter"><h2>Vous êtes hors du Togo ?</h2>
        <p class="discret">Import Public livre au Togo. Ailleurs, ${esc(nomM(m))} vous sert directement : contactez son représentant dans votre pays.</p>
        <div class="bq-reps">${(ct.representants || []).map((r) => `<a class="btn btn-second btn-petit" target="_blank" rel="noopener" href="${esc(waLien(r.whatsapp, msg))}">
          ${esc(nomPays(r.pays))}${r.zone ? ' · ' + esc(r.zone) : ''} : ${esc(r.nom || 'Représentant')}</a>`).join('')}
          ${ct.international ? `<a class="btn btn-ok btn-petit" target="_blank" rel="noopener" href="${esc(waLien(ct.international, msg))}">Autre pays : nous écrire sur WhatsApp</a>` : ''}</div></div>`;
    }
  }

  // ==================================================================
  // #/invitation/<token> : rejoindre une boutique (secrétaire, associé, représentant, propriétaire)
  // ==================================================================
  async function vueInvitation(token) {
    const { data: inv } = await sb.rpc('voir_invitation', { p_token: token || '' });
    if (!inv) { try { localStorage.removeItem('ip_invit'); } catch { /* */ }
      vue.innerHTML = '<div class="carte vide">Ce lien d\'invitation n\'est plus valable (déjà utilisé ou annulé). Demandez un nouveau lien à la personne qui vous l\'a envoyé.</div>'; return; }
    const role = { proprietaire: 'propriétaire', gestionnaire: 'secrétaire / gestionnaire', representant: 'représentant(e)' }[inv.role];
    vue.innerHTML = `<div class="carte invitation-carte"><p class="sur-titre">Invitation</p>
      <h1>Rejoignez ${esc(inv.boutique)}</h1>
      <p>Vous êtes invité(e) en tant que <b>${esc(role)}</b>${inv.pays ? ` pour <b>${esc(nomPays(inv.pays))}</b>${inv.zone ? ' (' + esc(inv.zone) + ')' : ''}` : ''} sur Import Public.</p>
      ${inv.expiree ? '<div class="alerte alerte-ko">Ce lien a expiré. Demandez un nouveau lien.</div>'
        : etat.session ? '<button class="btn btn-large" id="inv-accepter">Accepter l\'invitation</button>'
        : `<p class="discret">Créez votre compte avec l'adresse e-mail de votre choix, ou connectez-vous si vous en avez déjà un. Vous reviendrez ici pour accepter.</p>
           <div class="boutons"><a class="btn btn-large" href="#/compte?inscription=1&retour=${encodeURIComponent('/invitation/' + token)}">Créer mon compte</a>
           <a class="btn btn-second btn-large" href="#/compte?retour=${encodeURIComponent('/invitation/' + token)}">Me connecter</a></div>`}</div>`;
    try { localStorage.setItem('ip_invit', JSON.stringify(token)); } catch { /* */ }
    const b = document.getElementById('inv-accepter');
    if (b) b.addEventListener('click', () => occupe(b, async () => {
      const { data: mid, error } = await sb.rpc('accepter_invitation', { p_token: token });
      if (error) { toast(msgErreur(error), 'ko'); return; }
      try { localStorage.removeItem('ip_invit'); } catch { /* */ }
      await chargerMesMarchands();
      toast('Bienvenue dans l\'équipe !');
      location.hash = '#/espace-vendeur/' + mid;
    }));
  }

  return {
    routes: { vendre: vueVendre, 'espace-vendeur': vueEspace, boutique: vueBoutique, invitation: vueInvitation },
    onglets: { vendre: 'compte', 'espace-vendeur': 'compte', boutique: 'disponible', invitation: 'compte' },
    chargerMesMarchands, cartesCompte, marchandDe, blocVendeur, blocPaiementMarchand
  };
};
