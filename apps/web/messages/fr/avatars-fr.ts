import type { avatarErrorsDe, avatarsDe } from '../avatars-de';

export const avatarsFr: typeof avatarsDe = {
  avatars: {
    title: 'Avatars',
    lead: 'Choisissez un pack. Chaque membre sans image de profil obtient automatiquement un avatar sur votre page, toujours le même. Toute personne qui télécharge une image garde sa propre image.',
    choose: 'Boîte',
    active: 'En activité',
    count: (n: number) => `${n} conceptions`,
    none: ["Pas d'emballage", 'Les membres sans photo montrent leurs initiales.'],
    packs: {
      glow: [
        'Des êtres éclaboussés',
        "Des formes simples qui brillent dans l'obscurité et vous taille vers le haut.",
      ],
      collage: ['Visages en papier', 'Têtes bizarres, comme si coupées à partir de la carte colorée.'],
      heroes: ["Héros d'animaux", "D'un renard dans un chapeau sorcier à une grenouille avec une couronne."],
      doodles: ['Gang de Doodle', "Blobs de couleur avec bras d'encre et de grands sentiments."],
      monsters: ["Monstres d'argile", 'Loud, denté et plutôt squishy.'],
    },
    preview: 'Comment ça se présente sur votre page',
    previewText:
      'Dans les commentaires, forums et discussions, dans votre boîte de réception et dans votre liste de membres.',
    examples: [
      ['Lea Brunner', 'Un nouveau poste enfin, merci!'],
      ['Noé', 'La dernière photo est ma préférée.'],
      ['Mira K.', 'La première fois ici, et je reste.'],
      ['Tim Vogt', 'Quand est-ce que la prochaine partie arrive ?'],
    ],
    own: {
      title: 'Chargez votre propre paquet',
      text: 'Utilisez vos propres photos, par exemple votre mascotte en différentes couleurs.',
      full: (max: number) =>
        `Vous avez déjà ${max} packs de votre propre. Supprimez un pour télécharger un autre.`,
      add: 'Votre propre sac',
      yours: 'Votre propre sac.',
      edit: (name: string) => `Modifier ${name}`,
      editShort: 'Modifier',
      name: 'Nom du colis',
      nameExample: 'Par exemple, mes renards',
      nameMissing: 'Donnez un nom à la boîte.',
      images: 'Photos',
      choose: 'Choisir des images',
      drop: 'ou les traîner ici, plusieurs à la fois si vous voulez',
      imagesMissing: 'Chargez au moins une photo.',
      count: (n: number, max: number) => `${n} jusqu'à ${max}`,
      loading: (done: number, all: number) => `${done} de ${all} téléchargé ...`,
      imageNumber: (n: number) => `Conception ${n}`,
      removeImage: (n: number) => `Supprimer le modèle ${n}`,
      keep: "Lorsque vous ajoutez des photos, seulement quelques membres changent de visage. Lorsque vous en supprimez un, seuls ceux qui l'ont eu en obtiennent un nouveau.",
      tooSmall: (min: number) => `L'image est trop petite. Elle nécessite au moins ${min} × ${min} pixels.`,
      tooLarge: (mb: number) => `L'image est trop grande. La limite est de ${mb} Mo.`,
      tooMany: (max: number) => `Un pack contient jusqu'à ${max} photos. Le reste ont été laissés à l'écart.`,
      save: 'Enregistrer le paquet',
      created: "Pack sauvegardé. Sélectionnez-le pour que vos membres l'obtiennent.",
      saved: 'Pack sauvé.',
      remove: 'Supprimer le paquet',
      removeTitle: (name: string) => `Supprimer ${name}?`,
      removeText: 'Le paquet et ses photos disparaîtront.',
      removeActive:
        "Ce pack est actif. Les membres sans image de profil afficheront leurs initiales à nouveau jusqu'à ce que vous choisissiez un autre.",
      removed: 'Pack supprimé.',
      guideTitle: 'Ce dont les images ont besoin',
      circle: 'Seul le cercle est visible. Laissez de la place au bord.',
      guide: (size: number, min: number, mb: number, good: number, max: number) => [
        ['Forme', 'Square. Pour des images larges ou hautes, seulement les séjours du milieu.'],
        [
          'Taille',
          `Idéalement ${size} × ${size} pixels, au moins ${min} × ${min}. Nous réduisons les plus grands.`,
        ],
        ['Format', `JPG, PNG ou WebP, jusqu'à ${mb} Mo chacun. Les animations ne fonctionnent pas.`],
        ['Numéro', `1 à ${max} images. D'environ ${good}, vos membres se ressemblent rarement.`],
        [
          'Conception',
          "Simple et audacieux, car les avatars sont petits. N'utilisez que des images auxquelles vous avez le droit.",
        ],
      ],
    },
  },
};
export const avatarErrorsFr: typeof avatarErrorsDe = {
  too_many_avatar_packs: "Vous ne pouvez pas avoir plus de packs de votre propre. Supprimer un d'abord.",
};
