import type { Scene } from "./types.js";

export const SCENES: Scene[] = [
  { number: 1, title: "Encontro de Liderança", description: "Tire uma foto com os três reitores juntos." },
  { number: 2, title: "Missão Impossível", description: "Reúna cinco pessoas de setores diferentes em uma única fotografia. Todas deverão estar fazendo careta." },
  { number: 3, title: "Risada Contagiante", description: "Tire uma foto de alguém dando muita risada, registrando um momento espontâneo e divertido." },
  { number: 4, title: "Missão Coletiva", description: "Tire uma foto coletiva com quatro ou mais pessoas." },
  { number: 5, title: "Operação Camuflagem", description: "Encontre duas pessoas usando roupas da mesma cor e tire uma foto com elas." },
  { number: 6, title: "Operação Gerações", description: "Tire uma foto com o colega mais antigo e um dos mais novos na instituição." },
  { number: 7, title: "Amizade em Missão", description: "Tire uma foto com um colega de trabalho, fazendo uma pose divertida que represente amizade e parceria.", suggested: true },
  { number: 8, title: "Pose de Agente", description: "Tire uma foto com duas ou mais pessoas fazendo uma pose de equipe, como se participassem de uma missão secreta.", suggested: true }
];
