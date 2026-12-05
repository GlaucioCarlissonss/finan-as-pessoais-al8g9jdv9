/* Central de Ajuda: FAQ em acordeão, em PT-BR. */
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Card, CardContent } from '@/components/ui/card'

const FAQ = [
  {
    p: 'Como adiciono um lançamento?',
    r: 'Toque no botão verde "+ Novo" no topo da barra lateral (ou no botão flutuante no celular), escolha receita ou despesa, preencha valor, data, conta ou cartão e salve. Você também pode editar ou excluir qualquer lançamento pela lista de Lançamentos.',
  },
  {
    p: 'Como funciona o saldo atual?',
    r: 'O saldo atual é a soma de todas as receitas menos todas as despesas já registradas, acumulado até o fim do mês selecionado no topo. Lançamentos futuros entram no saldo quando chega a data dele.',
  },
  {
    p: 'Por que meu gasto no cartão não diminuiu o saldo?',
    r: 'Compras no cartão de crédito não saem da conta na hora: elas entram na fatura do mês correspondente e são somadas no card "Cartão de crédito" do dashboard. O saldo da conta só muda quando você registra o pagamento da fatura.',
  },
  {
    p: 'Quando uma compra entra na fatura?',
    r: 'Compras feitas até o dia de fechamento do cartão entram na fatura do mesmo mês; depois do fechamento, entram na fatura do mês seguinte. Você vê isso ao abrir um cartão na tela Cartões.',
  },
  {
    p: 'Como funcionam os orçamentos?',
    r: 'Na tela Orçamentos você define um limite por categoria para o mês. O dashboard mostra "Ainda posso gastar" com base nesses limites, e a barra de cada orçamento fica amarela perto do limite e vermelha quando estoura.',
  },
  {
    p: 'Como acompanho meus objetivos?',
    r: 'Na tela Objetivos você cria uma meta (ex.: reserva de emergência), define o valor total e registra quanto já guardou. A barra de progresso mostra o quanto falta para atingir cada objetivo.',
  },
  {
    p: 'Posso anexar um comprovante no lançamento?',
    r: 'Sim. Ao criar ou editar um lançamento, use o campo "Anexo" para enviar uma foto ou PDF do comprovante, ou cole o link de um arquivo externo. O anexo aparece ao abrir os detalhes do lançamento.',
  },
  {
    p: 'Como altero meu nome ou o tema do app?',
    r: 'Vá em Configurações (no menu do avatar, no canto do header): lá você muda o nome que aparece no perfil e alterna entre tema claro e escuro.',
  },
  {
    p: 'Meus dados estão seguros?',
    r: 'Cada usuário só enxerga os próprios lançamentos, contas e cartões — o acesso é individual por login. Não compartilhe sua senha com ninguém.',
  },
]

export default function CentralAjuda() {
  return (
    <div className="space-y-4 p-4 md:p-6">
      <h1 className="text-2xl font-bold text-slate-900">Central de Ajuda</h1>
      <p className="max-w-2xl text-sm text-slate-600">
        Dúvidas frequentes sobre o uso do app. Se não encontrar o que procura, fale com o suporte
        pelo e-mail cadastrado na sua conta.
      </p>

      <Card>
        <CardContent className="pt-4">
          <Accordion type="single" collapsible className="w-full">
            {FAQ.map((f, i) => (
              <AccordionItem key={i} value={`faq-${i}`}>
                <AccordionTrigger className="text-left text-sm font-semibold text-slate-800">
                  {f.p}
                </AccordionTrigger>
                <AccordionContent className="text-sm text-slate-600">{f.r}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </CardContent>
      </Card>
    </div>
  )
}
