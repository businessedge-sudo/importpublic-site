// Import Public : envoi de colis à l'intérieur du Togo (fonctionnalité « envoi_colis »)
//  - #/envoyer        : formulaire d'envoi avec prix immédiat
//  - #/envois         : mes envois (envoyés et reçus)
//  - #/envoi/<token>  : suivi (lien personnel, fonctionne sans compte)
window.IP_ENVOIS = function (ctx) {
  const { sb, fcfa, date, esc, msgErreur, toast, occupe, compresserImage, normTel } = window.IA;
  const { etat, vue } = ctx;
  const I = window.ICO;
  const TAILLES = [['petit', 'Petit', 'Enveloppe, téléphone, sachet : tient dans un sac à dos (3 kg max)'],
    ['moyen', 'Moyen', 'Carton à chaussures jusqu\'à un carton moyen (10 kg max)'],
    ['grand', 'Grand', 'Gros carton, sac de marchandises (25 kg max)']];
  const ETAPES = [['cree', 'Envoi enregistré'], ['depose', 'Colis déposé'], ['en_route', 'En route'], ['arrive', 'Arrivé, prêt au retrait'], ['remis', 'Remis au destinataire']];
  const libStatut = (s) => (ETAPES.find((e) => e[0] === s) || [s, s === 'annule' ? 'Annulé' : s])[1];
  const voit = () => (etat.fonctions || []).includes('envoi_colis');

  function carteCompte() {
    return voit() ? `<a class="carte carte-ac" href="#/envoyer"><span class="carte-ac-ico">${I.colis}</span>
      <div><b>Envoyer un colis</b><span>Partout au Togo · déposez près de chez vous, suivi à chaque étape</span></div>${I.fleche}</a>
      <a class="carte carte-ac" href="#/envois"><span class="carte-ac-ico">${I.colis}</span><div><b>Mes envois</b><span>Colis envoyés et reçus</span></div>${I.fleche}</a>` : '';
  }

  // Bloc « Envois de colis » sur la page Mes colis
  async function blocMesColis() {
    if (!voit() || !etat.session) return '';
    const uid = etat.session.user.id;
    const { data } = await sb.from('envois').select('reference,statut,description,ville_depart,ville_arrivee,total,cree_le,suivi_token,expediteur_id,destinataire_nom')
      .or(`expediteur_id.eq.${uid},destinataire_id.eq.${uid}`).neq('statut', 'annule').order('cree_le', { ascending: false }).limit(10);
    return `<div class="carte"><div class="ev-cmd-tete"><h2>Envois de colis</h2><a class="btn btn-petit" href="#/envoyer">+ Envoyer un colis</a></div>
      ${(data || []).length ? data.map((e) => `<a class="ligne" href="#/envoi/${e.suivi_token}">
          <div style="flex:1;min-width:0"><div class="ligne-titre">${esc(e.ville_depart)} → ${esc(e.ville_arrivee)} · ${esc(e.description)}</div>
            <small>${esc(e.reference)} · ${e.expediteur_id === uid ? 'pour ' + esc(e.destinataire_nom) : 'reçu'} · ${esc(date(e.cree_le))}</small></div>
          <span class="badge badge-info">${esc(libStatut(e.statut))}</span></a>`).join('')
        : '<p class="discret">Envoyez un colis partout au Togo : déposez-le près de chez vous, vous et votre destinataire êtes prévenus à chaque étape.</p>'}
      ${(data || []).length >= 10 ? '<a href="#/envois">Voir tous mes envois</a>' : ''}</div>`;
  }

  async function vueEnvoyer() {
    if (!voit()) { vue.innerHTML = '<div class="carte vide">Bientôt disponible.</div>'; return; }
    if (!etat.session) { location.hash = '#/compte?retour=' + encodeURIComponent('/envoyer'); return; }
    const [{ data: points }, { data: villes }, { data: params }] = await Promise.all([
      sb.from('points_retrait').select('id,nom,ville,adresse,horaires,collecte').eq('actif', true).order('ville').order('nom'),
      sb.from('villes_colis').select('nom,zone').eq('actif', true).order('zone').order('nom'),
      sb.from('parametres').select('cle,valeur').like('cle', 'colis_%')]);
    const P = Object.fromEntries((params || []).map((x) => [x.cle, Number(x.valeur)]));
    const depots = (points || []).filter((p) => p.collecte);
    if (!depots.length) { vue.innerHTML = '<div class="carte vide">Aucun point de dépôt ouvert pour le moment.</div>'; return; }
    vue.innerHTML = `
      <h1>Envoyer un colis</h1>
      <div class="deux-colonnes"><div class="colonne">
      <form class="carte" id="form-envoi">
        <label for="e-dep">Où déposez-vous le colis ?</label>
        <select id="e-dep" required>${depots.map((p) => `<option value="${p.id}" data-ville="${esc(p.ville)}">${esc(p.ville)} · ${esc(p.nom)}${p.adresse ? ' (' + esc(p.adresse) + ')' : ''}</option>`).join('')}</select>
        <label for="e-arr">Ville de destination</label>
        <select id="e-arr" required><option value="">Choisir…</option>${(villes || []).map((v) => `<option>${esc(v.nom)}</option>`).join('')}</select>
        <label for="e-pt">Point de retrait à l'arrivée</label><select id="e-pt"><option value="">Choisissez d'abord la ville</option></select>
        <label>Taille du colis</label>
        <div class="tailles">${TAILLES.map(([k, l, d], i) => `<label class="taille"><input type="radio" name="taille" value="${k}" ${i === 0 ? 'checked' : ''}><b>${l}</b><small>${d}</small></label>`).join('')}</div>
        <label for="e-desc">Contenu du colis</label><input id="e-desc" required maxlength="120" placeholder="Ex. : pagnes, documents, téléphone…">
        <label for="e-val">Valeur du contenu (facultatif)</label><input id="e-val" type="number" min="0" step="500" placeholder="En F CFA">
        <p class="aide">Couvert gratuitement jusqu'à ${fcfa(P.colis_plafond_dedommagement || 10000)}. Au-delà, assurance de ${P.colis_taux_assurance || 10} % de la valeur déclarée.</p>
        <h3>Destinataire</h3>
        <label for="e-nom">Nom</label><input id="e-nom" required maxlength="80">
        <label for="e-tel">Téléphone (WhatsApp)</label><input id="e-tel" type="tel" required placeholder="90 00 00 00">
        <label for="e-photo">Photo du colis (facultatif)</label><input id="e-photo" type="file" accept="image/*">
        <div class="prix-envoi" id="e-prix"><span>Prix</span><b>-</b></div>
        <button class="btn btn-large" style="margin-top:12px">Enregistrer l'envoi</button>
        <p class="aide">Vous payez au dépôt du colis. Garde gratuite ${P.colis_garde_jours || 5} jours au point de retrait, puis ${fcfa(P.colis_garde_prix_jour || 200)} par jour.</p>
      </form></div>
      <div class="colonne"><div class="carte"><h2>Comment ça marche</h2><ol class="liste-avantages">
        <li>Enregistrez l'envoi ici : le prix s'affiche tout de suite.</li>
        <li>Déposez le colis au point choisi et payez sur place.</li>
        <li>Vous et le destinataire êtes prévenus à chaque étape.</li>
        <li>Le destinataire retire le colis avec son code, ou se le fait livrer.</li></ol></div></div></div>`;
    const dep = document.getElementById('e-dep'); const arr = document.getElementById('e-arr'); const pt = document.getElementById('e-pt');
    const prixZone = document.querySelector('#e-prix b');
    const majPoints = () => {
      const l = (points || []).filter((p) => p.ville === arr.value);
      pt.innerHTML = l.length ? l.map((p) => `<option value="${p.id}">${esc(p.nom)}${p.adresse ? ' · ' + esc(p.adresse) : ''}</option>`).join('') : '<option value="">Aucun point dans cette ville pour l\'instant</option>';
    };
    const majPrix = async () => {
      const villeDep = dep.selectedOptions[0] && dep.selectedOptions[0].dataset.ville;
      if (!arr.value || !villeDep) { prixZone.textContent = '-'; return; }
      const { data, error } = await sb.rpc('tarif_colis', { p_depart: villeDep, p_arrivee: arr.value,
        p_taille: document.querySelector('input[name=taille]:checked').value, p_valeur: Number(document.getElementById('e-val').value) || null });
      prixZone.innerHTML = error ? `<small>${esc(msgErreur(error))}</small>` : `${fcfa(data.total)}${data.assurance ? ` <small>(dont assurance ${fcfa(data.assurance)})</small>` : ''}`;
    };
    arr.addEventListener('change', () => { majPoints(); majPrix(); });
    [dep, document.getElementById('e-val')].forEach((x) => x.addEventListener('change', majPrix));
    document.querySelectorAll('input[name=taille]').forEach((x) => x.addEventListener('change', majPrix));
    document.getElementById('form-envoi').addEventListener('submit', (ev) => {
      ev.preventDefault();
      occupe(ev.target.querySelector('button'), async () => {
        let photo = null;
        const f = document.getElementById('e-photo').files[0];
        if (f) {
          const blob = await compresserImage(f, 1280, 0.8);
          photo = `${etat.session.user.id}/${Date.now()}.jpg`;
          const up = await sb.storage.from('envois').upload(photo, blob, { contentType: blob.type || 'image/jpeg' });
          if (up.error) { toast(msgErreur(up.error), 'ko'); return; }
        }
        const { data: tok, error } = await sb.rpc('creer_envoi', {
          p_point_depart: dep.value, p_ville_arrivee: arr.value, p_point_arrivee: pt.value || null,
          p_taille: document.querySelector('input[name=taille]:checked').value, p_description: document.getElementById('e-desc').value.trim(),
          p_dest_nom: document.getElementById('e-nom').value.trim(), p_dest_tel: normTel(document.getElementById('e-tel').value, 'TG'),
          p_valeur: Number(document.getElementById('e-val').value) || null, p_photo: photo });
        if (error) { toast(msgErreur(error), 'ko'); return; }
        toast('Envoi enregistré ! Déposez votre colis au point choisi.');
        location.hash = '#/envoi/' + tok;
      });
    });
  }

  async function vueMesEnvois() {
    if (!etat.session) { location.hash = '#/compte'; return; }
    const uid = etat.session.user.id;
    const { data } = await sb.from('envois').select('reference,statut,description,ville_depart,ville_arrivee,total,cree_le,suivi_token,expediteur_id,destinataire_nom')
      .or(`expediteur_id.eq.${uid},destinataire_id.eq.${uid}`).order('cree_le', { ascending: false }).limit(50);
    const ligne = (e) => `<a class="carte ev-cmd" href="#/envoi/${e.suivi_token}" style="display:block;text-decoration:none;color:inherit">
      <div class="ev-cmd-tete"><b>${esc(e.reference)} · ${esc(e.ville_depart)} → ${esc(e.ville_arrivee)}</b><span class="badge badge-info">${esc(libStatut(e.statut))}</span></div>
      <p class="discret">${e.expediteur_id === uid ? 'Pour ' + esc(e.destinataire_nom) : 'Reçu'} · ${esc(e.description)} · ${fcfa(e.total)} · ${esc(date(e.cree_le))}</p></a>`;
    vue.innerHTML = `<h1>Mes envois</h1>${voit() ? '<a class="btn" href="#/envoyer">+ Envoyer un colis</a>' : ''}
      ${(data || []).map(ligne).join('') || '<div class="carte vide">Aucun envoi pour l\'instant.</div>'}`;
  }

  async function vueSuiviEnvoi(token) {
    const { data: e, error } = await sb.rpc('suivi_envoi', { p_token: token || '' });
    if (error || !e) { vue.innerHTML = '<div class="carte vide">Ce lien de suivi n\'est pas valide.</div>'; return; }
    const faits = Object.fromEntries((e.etapes || []).map((x) => [x.statut, x]));
    vue.innerHTML = `
      <h1>Colis ${esc(e.reference)}</h1>
      <div class="deux-colonnes"><div class="colonne">
      <div class="carte"><p><b>${esc(e.ville_depart)} → ${esc(e.ville_arrivee)}</b> · ${esc(e.description)}</p>
        <p class="discret">De ${esc(e.expediteur || '')} pour ${esc(e.destinataire)}</p>
        ${e.statut === 'annule' ? '<div class="alerte alerte-ko">Cet envoi a été annulé.</div>' : ''}
        <ol class="frise-envoi">${ETAPES.map(([k, l]) => `<li class="${faits[k] ? 'fait' : ''}"><b>${l}</b>${faits[k] ? `<small>${esc(date(faits[k].le, true))}${faits[k].lieu ? ' · ' + esc(faits[k].lieu) : ''}</small>` : ''}</li>`).join('')}</ol></div>
      </div><div class="colonne">
      ${e.code ? `<div class="carte code-retrait"><span>Code de retrait</span><b>${esc(e.code)}</b><small>Donnez ce code au point de retrait. Gardez-le pour vous.</small></div>` : ''}
      ${e.point ? `<div class="carte"><h2>Point de retrait</h2><p><b>${esc(e.point.nom)}</b><br>${esc(e.point.adresse || '')}</p>${e.point.horaires ? `<p class="discret">${esc(e.point.horaires)}</p>` : ''}</div>` : ''}
      ${e.statut === 'cree' ? `<div class="carte"><p>À payer au dépôt : <b>${fcfa(e.total)}</b></p></div>` : ''}
      ${['en_route', 'arrive', 'depose'].includes(e.statut) ? (e.livraison_domicile
        ? `<div class="carte"><h2>Livraison à domicile</h2><p>Demande reçue${e.frais_livraison ? ' · frais : <b>' + fcfa(e.frais_livraison) + '</b>' : ' : nous vous indiquons les frais très vite.'}</p></div>`
        : `<form class="carte" id="form-livr"><h2>Se faire livrer</h2><p class="discret">Les frais dépendent de la distance et de la taille du colis. Nous vous les indiquons avant de livrer.</p>
          <label for="l-adr">Votre adresse (quartier et un repère)</label><input id="l-adr" required maxlength="200"><button class="btn" style="margin-top:10px">Demander la livraison</button></form>`) : ''}
      ${!etat.session ? `<div class="carte"><p>Créez votre compte Import Public, c'est gratuit : vous serez prévenu automatiquement et pourrez envoyer vos propres colis.</p>
        <a class="btn" href="#/compte?inscription=1">Créer mon compte</a></div>` : ''}
      </div></div>`;
    const fl = document.getElementById('form-livr');
    if (fl) fl.addEventListener('submit', (ev) => {
      ev.preventDefault();
      occupe(fl.querySelector('button'), async () => {
        const { error: er } = await sb.rpc('demander_livraison_envoi', { p_token: token, p_adresse: document.getElementById('l-adr').value.trim() });
        if (er) { toast(msgErreur(er), 'ko'); return; }
        toast('Demande envoyée : nous vous indiquons les frais'); vueSuiviEnvoi(token);
      });
    });
  }

  return {
    routes: { envoyer: vueEnvoyer, envois: vueMesEnvois, envoi: vueSuiviEnvoi },
    onglets: { envoyer: 'colis', envois: 'colis', envoi: 'colis' },
    blocMesColis
  };
};
