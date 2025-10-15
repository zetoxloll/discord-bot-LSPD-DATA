import 'dotenv/config';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  GatewayIntentBits,
  ModalBuilder,
  PermissionFlagsBits,
  REST,
  Routes,
  TextInputBuilder,
  TextInputStyle
} from 'discord.js';

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;
const guildId = process.env.GUILD_ID;              // pour choisir le serveur (si le bot en a plusieurs)
const buttonChannelId = process.env.BUTTON_CHANNEL_ID; // salon où poster le bouton (recommandé)

// ---------- Utils
function slugify(fullName) {
  return fullName
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

function initialFromLastName(nom) {
  const cleaned = (nom || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toUpperCase();
  const first = cleaned[0];
  return first && /[A-Z]/.test(first) ? first : '#';
}

async function getOrCreateCategory(guild, categoryName) {
  let cat = guild.channels.cache.find(
    c => c.type === ChannelType.GuildCategory && c.name === categoryName
  );
  if (!cat) {
    cat = await guild.channels.create({
      name: categoryName,
      type: ChannelType.GuildCategory,
      reason: `Création auto pour initiale ${categoryName}`
    });
  }
  return cat;
}

// ---------- Client
const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

client.once('ready', async () => {
  console.log(`🤖 Connecté en tant que ${client.user.tag}`);

  // Poster (ou reposter) le bouton au démarrage
  try {
    const guild = guildId
      ? await client.guilds.fetch(guildId)
      : client.guilds.cache.first();

    if (!guild) {
      console.warn('⚠️ Aucune guilde trouvée pour poster le bouton.');
      return;
    }

    // Trouver le salon où poster
    let channel = null;
    if (buttonChannelId) {
      channel = await guild.channels.fetch(buttonChannelId).catch(() => null);
    }
    if (!channel) {
      // fallback : salon système ou 1er salon texte visible
      channel =
        (guild.systemChannelId && await guild.channels.fetch(guild.systemChannelId).catch(() => null)) ||
        guild.channels.cache.find(c => c.type === ChannelType.GuildText && c.viewable);
    }
    if (!channel || channel.type !== ChannelType.GuildText) {
      console.warn('⚠️ Impossible de trouver un salon texte pour poster le bouton.');
      return;
    }

    // Composer le bouton
    const btn = new ButtonBuilder()
      .setCustomId('open_modal_creer_salon')
      .setLabel('Créer un salon')
      .setStyle(ButtonStyle.Primary);

    const row = new ActionRowBuilder().addComponents(btn);

    await channel.send({
      content: "Clique pour créer le dossier d'un civil :",
      components: [row]
    });

    console.log(`✅ Bouton posté dans #${channel.name}`);
  } catch (e) {
    console.error('Erreur lors du post du bouton :', e);
  }
});

// ---------- Interactions
client.on('interactionCreate', async (interaction) => {
  try {
    // 1) Clic sur le bouton -> ouvrir le modal
    if (interaction.isButton() && interaction.customId === 'open_modal_creer_salon') {
      const modal = new ModalBuilder()
        .setCustomId('modal_nom_prenom')
        .setTitle('Créer un salon');

      // Demander d’abord le NOM, puis le PRÉNOM
      const nom = new TextInputBuilder()
        .setCustomId('nom')
        .setLabel('Nom')
        .setPlaceholder('Dupont')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      const prenom = new TextInputBuilder()
        .setCustomId('prenom')
        .setLabel('Prénom')
        .setPlaceholder('Jean')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      const row1 = new ActionRowBuilder().addComponents(nom);
      const row2 = new ActionRowBuilder().addComponents(prenom);

      modal.addComponents(row1, row2);
      await interaction.showModal(modal);
      return;
    }

    // 2) Soumission du modal -> créer le salon
    if (interaction.isModalSubmit() && interaction.customId === 'modal_nom_prenom') {
      const nom = interaction.fields.getTextInputValue('nom');
      const prenom = interaction.fields.getTextInputValue('prenom');

      const initial = initialFromLastName(nom);
      const category = await getOrCreateCategory(interaction.guild, initial);

      const nameRaw = `${nom} ${prenom}`; // nom-prenom
      let channelName = slugify(nameRaw) || `salon-${interaction.user.username}`;

      // éviter collision
      const exists = interaction.guild.channels.cache.find(
        ch => ch.type === ChannelType.GuildText && ch.name === channelName
      );
      if (exists) channelName = `${channelName}-${Math.floor(Math.random() * 1000)}`;

      const everyoneId = interaction.guild.roles.everyone.id;

      const channel = await interaction.guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        parent: category.id,
        permissionOverwrites: [
          { id: everyoneId, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: interaction.user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ReadMessageHistory
            ]
          },
          {
            id: interaction.client.user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ManageChannels
            ]
          }
        ],
        reason: `Salon créé pour ${nameRaw} via bouton + modal`
      });

      await interaction.reply({
        content: `✅ Salon créé : <#${channel.id}> pour **${nom} ${prenom}** (catégorie **${initial}**).`,
        ephemeral: true
      });

      await channel.send(`Bienvenue ${interaction.user}! Salon créé pour **${nom} ${prenom}**.`);
    }
  } catch (err) {
    console.error(err);
    if (interaction.isRepliable()) {
      await interaction.reply({
        content: '❌ Une erreur est survenue.',
        ephemeral: true
      }).catch(() => {});
    }
  }
});

client.login(token);
