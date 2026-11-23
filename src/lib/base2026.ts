/* Base 2026 importada da planilha "CONTROLE DE GASTOS G & B 2026".
   ROWS: MM-DD;indiceCategoria;valor;fluxo
   fluxo R = receita previsivel, E = entrada eventual/divida, D = despesa */

export type CatBase = { nome: string; grupo: string; tipo: string; cartao: string }

export const CATEGORIAS_BASE: CatBase[] = [
  { nome: 'Salário', grupo: 'Renda', tipo: 'fixa', cartao: '' },
  { nome: 'Empréstimo recebido', grupo: 'Dívidas', tipo: 'variavel', cartao: '' },
  { nome: 'Sistema recorrente', grupo: 'Renda', tipo: 'variavel', cartao: '' },
  { nome: 'Outras entradas (sem origem)', grupo: 'Renda', tipo: 'variavel', cartao: '' },
  { nome: 'Financiamento imobiliário', grupo: 'Moradia', tipo: 'fixa', cartao: '' },
  { nome: 'Condomínio', grupo: 'Moradia', tipo: 'fixa', cartao: '' },
  { nome: 'Água', grupo: 'Moradia', tipo: 'fixa', cartao: '' },
  { nome: 'Energia elétrica', grupo: 'Moradia', tipo: 'fixa', cartao: '' },
  { nome: 'Internet', grupo: 'Moradia', tipo: 'fixa', cartao: '' },
  { nome: 'Plano de saúde', grupo: 'Saúde', tipo: 'fixa', cartao: '' },
  { nome: 'Alimentação e mercado', grupo: 'Alimentação', tipo: 'variavel', cartao: 'Cartão Itaú' },
  { nome: 'Empréstimo cartão Nubank', grupo: 'Dívidas', tipo: 'fixa', cartao: '' },
  {
    nome: 'Alimentação e outros',
    grupo: 'Alimentação',
    tipo: 'variavel',
    cartao: 'Cartão Bradesco',
  },
  { nome: 'Mercado Carrefour', grupo: 'Alimentação', tipo: 'variavel', cartao: 'Cartão Carrefour' },
  { nome: 'Casa e utensílios', grupo: 'Casa', tipo: 'variavel', cartao: 'Cartão Nubank (esposa)' },
  { nome: 'Seguro do carro', grupo: 'Transporte', tipo: 'fixa', cartao: 'Cartão Bradesco' },
  { nome: 'Seguro de vida', grupo: 'Saúde', tipo: 'fixa', cartao: '' },
  { nome: 'Roupas - Renner', grupo: 'Vestuário', tipo: 'variavel', cartao: 'Cartão Renner' },
  { nome: 'Roupas - C&A', grupo: 'Vestuário', tipo: 'variavel', cartao: 'Cartão C&A' },
  { nome: 'Faculdade (FIES)', grupo: 'Educação', tipo: 'fixa', cartao: '' },
  { nome: 'Impostos - DAS', grupo: 'Impostos', tipo: 'fixa', cartao: '' },
  { nome: 'Escola das filhas', grupo: 'Educação', tipo: 'fixa', cartao: '' },
  { nome: 'Telefonia e débitos avulsos', grupo: 'Casa', tipo: 'variavel', cartao: '' },
  { nome: 'Alimentação e combustível avulso', grupo: 'Alimentação', tipo: 'variavel', cartao: '' },
]

export const TETOS_BASE: { cartao: string; valor: number }[] = [
  { cartao: 'Cartão Itaú', valor: 5200 },
  { cartao: 'Cartão Bradesco', valor: 1650 },
  { cartao: 'Cartão Nubank (esposa)', valor: 1030 },
  { cartao: 'Cartão Renner', valor: 170 },
  { cartao: 'Cartão C&A', valor: 85 },
  { cartao: 'Cartão Carrefour', valor: 90 },
]

export const ROWS_BASE =
  '04-05;0;10000.00;R|04-05;1;3933.80;E|04-20;2;1119.00;R|04-28;3;600.00;E|04-24;4;1450.00;D|04-10;5;150.00;D|04-18;6;83.14;D|04-16;7;676.94;D|04-10;8;129.90;D|04-07;9;1564.26;D|04-10;10;6250.77;D|04-24;11;30.00;D|04-10;12;1145.75;D|04-14;13;193.99;D|04-09;14;1144.10;D|04-14;16;223.00;D|04-10;17;376.00;D|04-10;19;196.06;D|04-20;20;389.42;D|04-10;21;1072.50;D|04-15;22;576.61;D|05-05;0;10000.00;R|05-05;1;3170.00;E|05-20;2;1476.67;R|05-28;3;3195.22;E|05-24;4;1416.58;D|05-10;5;350.00;D|05-18;6;83.00;D|05-16;7;615.34;D|05-10;8;129.90;D|05-07;9;1564.26;D|05-10;10;6153.81;D|05-24;11;73.84;D|05-10;12;1897.83;D|05-14;13;172.00;D|05-09;14;1094.13;D|05-10;17;250.05;D|05-12;18;52.99;D|05-10;19;196.06;D|05-20;20;365.46;D|05-10;21;1072.50;D|05-15;23;600.00;D|06-05;0;10000.00;R|06-05;1;651.20;E|06-20;2;1540.00;R|06-28;3;2788.10;E|06-24;4;1418.92;D|06-10;5;350.00;D|06-18;6;99.00;D|06-16;7;658.51;D|06-10;8;129.90;D|06-07;9;1597.11;D|06-10;10;5806.70;D|06-24;11;152.55;D|06-10;12;1878.30;D|06-14;13;120.21;D|06-09;14;1184.67;D|06-14;16;237.91;D|06-10;17;215.08;D|06-12;18;125.17;D|06-10;19;196.06;D|06-20;20;178.12;D|06-10;21;1072.50;D|06-15;22;1025.50;D|07-05;0;10000.00;R|07-05;1;3000.00;E|07-20;2;1519.00;R|07-28;3;5580.00;E|07-24;4;1450.00;D|07-10;5;350.00;D|07-18;6;80.00;D|07-16;7;608.60;D|07-10;8;129.90;D|07-07;9;1564.26;D|07-10;10;6913.50;D|07-24;11;115.00;D|07-10;12;2052.91;D|07-14;13;120.21;D|07-09;14;1344.74;D|07-14;16;237.91;D|07-10;17;215.08;D|07-12;18;69.07;D|07-10;19;196.06;D|07-20;20;180.42;D|07-10;21;1072.50;D|07-15;22;1695.50;D|08-05;0;10000.00;R|08-20;2;3369.00;R|08-28;3;2211.00;E|08-24;4;1450.00;D|08-10;5;350.00;D|08-18;6;175.00;D|08-16;7;632.78;D|08-10;8;129.90;D|08-07;9;1564.26;D|08-10;10;5769.87;D|08-24;11;366.35;D|08-10;12;2781.98;D|08-14;13;120.21;D|08-09;14;1274.39;D|08-14;16;237.91;D|08-10;17;262.80;D|08-12;18;175.35;D|08-10;19;196.06;D|08-10;21;1072.50;D|08-15;22;160.00;D|09-05;0;10000.00;R|09-20;2;1600.00;R|09-28;3;9264.33;E|09-24;4;1426.04;D|09-10;5;170.00;D|09-18;6;226.08;D|09-16;7;804.39;D|09-10;8;129.90;D|09-07;9;1564.26;D|09-10;10;7137.54;D|09-24;11;289.51;D|09-10;12;2917.42;D|09-14;13;204.13;D|09-09;14;1360.62;D|09-14;16;237.91;D|09-10;17;198.84;D|09-12;18;138.36;D|09-10;19;196.06;D|09-10;21;1072.50;D|09-15;22;718.24;D|10-05;0;10000.00;R|10-20;2;2219.00;R|10-28;3;7001.15;E|10-24;4;1428.40;D|10-10;5;170.00;D|10-18;6;187.86;D|10-16;7;809.39;D|10-10;8;129.90;D|10-07;9;1596.59;D|10-10;10;7745.63;D|10-24;11;198.00;D|10-10;12;1824.26;D|10-14;13;111.73;D|10-09;14;1614.55;D|10-14;16;237.91;D|10-10;17;195.93;D|10-12;18;107.77;D|10-10;19;196.06;D|10-20;20;287.39;D|10-10;21;1072.50;D|10-15;22;180.00;D|11-05;0;10000.00;R|11-20;2;1950.00;R|11-28;3;13575.00;E|11-24;4;1426.04;D|11-10;5;170.00;D|11-18;6;150.00;D|11-16;7;877.40;D|11-10;8;129.90;D|11-07;9;1564.26;D|11-10;10;7282.04;D|11-24;11;30.00;D|11-10;12;1147.50;D|11-14;13;30.24;D|11-09;14;1735.25;D|11-14;16;237.91;D|11-10;17;198.84;D|11-12;18;107.77;D|11-10;19;196.06;D|11-20;20;87.05;D|11-10;21;1072.50;D|11-15;22;2660.00;D|12-05;0;10000.00;R|12-20;2;1950.00;R|12-28;3;10050.00;E|12-24;4;1426.04;D|12-10;5;170.00;D|12-18;6;150.00;D|12-16;7;700.00;D|12-10;8;129.90;D|12-07;9;1564.26;D|12-10;10;7745.63;D|12-24;11;30.00;D|12-10;12;1850.00;D|12-14;13;30.24;D|12-09;14;1094.13;D|12-15;15;141.09;D|12-14;16;237.91;D|12-10;17;198.84;D|12-12;18;107.77;D|12-10;19;196.06;D|12-20;20;87.05;D|12-10;21;1072.50;D|12-15;22;160.00;D'

export const MES_BASE = '2026-10'
