# Prompt Optimizer

Cette application web transforme une demande initiale en un prompt détaillé et exploitable par Claude Code. Son but est d'aider à formuler des demandes techniques plus claires avant de les confier à une IA.

## Fonctionnement

1. L'utilisateur saisit sa demande dans l'interface.
2. Un premier agent repère les éléments ambigus et pose, si nécessaire, des questions de clarification.
3. Les réponses sont reformulées pour enrichir le contexte de départ.
4. Trois passes successives produisent le prompt final : structuration, relecture critique, puis finition.
5. L'interface affiche les résultats de chaque passe, le prompt final et un indicateur de qualité.

Les traitements IA passent par OpenRouter et les mises à jour de progression sont envoyées à l'interface en temps réel via SSE.

## Lancer le projet

Installez les dépendances, puis démarrez le serveur :

```bash
npm install
npm start
```

L'application est alors disponible sur `http://localhost:3000` (ou sur le port fourni dans la variable d'environnement `PORT`).

## Configuration

Créez un fichier `.env` à la racine du projet et renseignez la clé OpenRouter utilisée par les agents :

```env
OPENROUTER_API_KEY=votre_cle
```

## Organisation

- `server.js` : serveur Express et routes API.
- `public/` : interface web statique (HTML, CSS et JavaScript).
- `agents/` : agents chargés de l'analyse, de la clarification et des trois passes de génération.
