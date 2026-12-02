import type { Scene } from "./types.js";

export const SCENES: Scene[] = [
  { number: 1, title: "Encontro de Liderança", description: "Tire uma foto com os três reitores juntos." },
  { number: 2, title: "Conexão entre Setores", description: "Tire uma foto com alguém de outro setor. Os dois deverão estar fazendo careta." },
  { number: 3, title: "Risada Contagiante", description: "Tire uma foto de alguém dando muita risada, registrando um momento espontâneo e divertido." },
  { number: 4, title: "Missão Coletiva", description: "Tire uma foto coletiva com quatro ou mais pessoas." },
  { number: 5, title: "Operação Colorida", description: "Tire uma foto com alguém usando a cor atribuída à sua missão: {{COR}}." },
  { number: 6, title: "Dupla em Ação", description: "Tire uma foto com um casal." },
  { number: 7, title: "Amizade em Missão", description: "Tire uma foto com um colega de trabalho, fazendo uma pose divertida que represente amizade e parceria.", suggested: true },
  { number: 8, title: "Pose de Agente", description: "Tire uma foto com duas ou mais pessoas fazendo uma pose de equipe, como se participassem de uma missão secreta.", suggested: true }
];
