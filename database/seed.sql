MERGE scenes AS target
USING (VALUES
  (1, N'Encontro de Liderança', N'Tire uma foto com os três reitores juntos.', 0),
  (2, N'Conexão entre Setores', N'Tire uma foto com alguém de outro setor. Os dois deverão estar fazendo careta.', 0),
  (3, N'Risada Contagiante', N'Tire uma foto de alguém dando muita risada, registrando um momento espontâneo e divertido.', 0),
  (4, N'Missão Coletiva', N'Tire uma foto coletiva com quatro ou mais pessoas.', 0),
  (5, N'Operação Colorida', N'Tire uma foto com alguém usando a cor atribuída à sua missão: {{COR}}.', 0),
  (6, N'Dupla em Ação', N'Tire uma foto com um casal.', 0),
  (7, N'Amizade em Missão', N'Tire uma foto com um colega de trabalho, fazendo uma pose divertida que represente amizade e parceria.', 1),
  (8, N'Pose de Agente', N'Tire uma foto com duas ou mais pessoas fazendo uma pose de equipe, como se participassem de uma missão secreta.', 1)
) AS source(scene_number,title,description_template,suggested)
ON target.scene_number = source.scene_number
WHEN MATCHED THEN UPDATE SET title=source.title, description_template=source.description_template, suggested=source.suggested
WHEN NOT MATCHED THEN INSERT(scene_number,title,description_template,suggested)
VALUES(source.scene_number,source.title,source.description_template,source.suggested);
