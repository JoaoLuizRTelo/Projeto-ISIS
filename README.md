# Sistema para Gestão de Clínicas Odontológicas: Especificação Técnica e Prototipagem

## 1. Introdução

O setor de clínicas odontológicas enfrenta desafios significativos na modernização de seus processos administrativos e financeiros. Embora 85,7% dos cirurgiões-dentistas reconheçam a importância dos softwares de gestão, barreiras como falta de treinamento (55,4%), suporte técnico ineficiente (42,9%), dificuldades operacionais da equipe (73,2%) e desconhecimento sobre segurança da informação (60,7%) limitam a adesão plena a essas ferramentas.

O presente documento apresenta a especificação técnica detalhada do sistema web desenvolvido para gestão integrada de clínicas odontológicas. Este sistema busca automatizar processos administrativos e financeiros, oferecendo uma solução multiplataforma que integra funcionalidades essenciais como agendamento, gestão de pacientes, controle financeiro customizável e notificações internas automatizadas.

A proposta central é criar uma plataforma que vá além dos softwares genéricos disponíveis no mercado, contemplando as particularidades da rotina odontológica brasileira, incluindo suporte a permutas, diferentes modalidades de pagamento e indicadores de desempenho operacional.

---

## 2. Descrição do Sistema

O sistema é uma aplicação web responsiva desenvolvida com tecnologias modernas que permite o gerenciamento completo de uma clínica odontológica, desde o agendamento de consultas até o controle financeiro de débitos e pagamentos.

### 2.1. Requisitos

Os requisitos do sistema foram identificados através de análise literária, entrevistas com profissionais do setor e observação de softwares atualmente disponíveis no mercado. O sistema necessita atender às necessidades específicas de pequenas e médias clínicas odontológicas, considerando a realidade operacional brasileira.

Os principais requisitos incluem:

- Cadastro e gestão completa de pacientes com histórico clínico
- Agendamento de consultas com sincronização automática com Google Calendar
- Controle financeiro robusto com suporte a múltiplas modalidades de pagamento
- Sistema de notificações internas automatizadas
- Gestão de cobranças com geração de acordos de parcelamento
- Interface intuitiva e fácil de usar, mesmo para usuários com pouca experiência técnica
- Conformidade com a Lei Geral de Proteção de Dados (LGPD)
- Acesso multiplataforma (desktop, tablet e smartphone)
- Relatórios e indicadores de desempenho operacional

### 2.2. Requisitos Funcionais e Não-Funcionais

#### Requisitos Funcionais

**Gestão de Pacientes**
- Cadastrar novos pacientes com dados pessoais, contato e histórico médico-odontológico
- Consultar informações de pacientes através de CPF ou nome
- Atualizar dados cadastrais de pacientes existentes
- Visualizar histórico clínico completo com registro de procedimentos e tratamentos

**Gestão de Agendamentos**
- Criar novos agendamentos de consultas
- Visualizar calendário de consultas disponíveis
- Atualizar horários de agendamentos
- Cancelar agendamentos com motivo registrado
- Sincronizar automaticamente com Google Calendar (bidirecional)
- Gerar lembretes automáticos para pacientes (SMS ou email, quando aplicável)

**Controle Financeiro**
- Registrar débitos de pacientes com descrição de procedimentos
- Criar acordos de parcelamento com definição de número de parcelas e datas
- Registrar pagamentos em dinheiro, cartão ou transferência
- Registrar permutas (quando aplicável)
- Calcular automaticamente saldos pendentes
- Visualizar status financeiro geral da clínica

**Gestão de Cobranças**
- Visualizar parcelas pendentes por paciente
- Gerar notificações automáticas de cobrança
- Registrar tentativas de contato para cobrança
- Visualizar inadimplência por período

**Notificações Internas**
- Alertas sobre novos débitos registrados
- Notificações de parcelas a vencer
- Lembretes de consultas agendadas para o dia
- Pendências de atendimento ou documentação

**Relatórios e Indicadores**
- Relatório financeiro mensal e anual
- Taxa de ocupação de horários
- Satisfação de pacientes (quando implementado sistema de feedback)
- Fluxo de caixa projetado
- Análise de inadimplência

#### Requisitos Não-Funcionais

**Segurança**
- Autenticação de usuários com credenciais seguras
- Criptografia de dados sensíveis (especialmente dados de pacientes)
- Conformidade com LGPD (Lei Geral de Proteção de Dados)
- Controle de acesso baseado em permissões (secretária, dentista, administrador)
- Registro de auditoria para operações críticas (exclusão de dados, alteração de valores)

**Performance**
- Tempo de resposta máximo de 2 segundos para operações de visualização
- Suporte simultâneo para pelo menos 20 usuários concorrentes
- Carregamento de telas em menos de 3 segundos
- Otimização de consultas ao banco de dados

**Usabilidade**
- Interface intuitiva sem necessidade de treinamento extenso
- Responsividade em dispositivos móveis (smartphones e tablets)
- Acessibilidade de acordo com padrões WCAG 2.1
- Suporte a navegadores modernos (Chrome, Firefox, Safari, Edge)

**Confiabilidade**
- Disponibilidade de 99.5% (máximo 36 horas de indisponibilidade por ano)
- Backup automático de dados diariamente
- Recuperação de falhas sem perda de dados
- Sistema de cache para operações frequentes

**Escalabilidade**
- Capacidade de crescimento para até 10.000 pacientes por clínica
- Possibilidade de expansão para múltiplas clínicas em uma plataforma
- Banco de dados otimizado para consultas em grande volume

**Portabilidade**
- Funciona em qualquer navegador moderno (web-based)
- Acesso de qualquer dispositivo conectado à internet
- Sincronização automática de dados entre dispositivos

---

## 3. Diagramas

### 3.1. Diagrama ER

```mermaid
erDiagram
    USUARIO ||--o{ AGENDAMENTO : cria
    USUARIO ||--o{ DEBITO : registra
    USUARIO ||--o{ NOTIFICACAO : recebe
    PACIENTE ||--o{ HISTORICOCLINICO : possui
    PACIENTE ||--o{ AGENDAMENTO : participa
    PACIENTE ||--o{ DEBITO : deve
    AGENDAMENTO }o--|| PACIENTE : agenda
    AGENDAMENTO }o--|| USUARIO : com
    DEBITO ||--o{ PARCELAMENTO : gera
    DEBITO }o--|| PACIENTE : de
    DEBITO }o--|| USUARIO : por
    DEBITO }o--o{ PROCEDIMENTO : contém
    PARCELAMENTO ||--o{ PARCELA : divide
    PARCELA ||--o{ PAGAMENTO : recebe
    PARCELA }o--|| PARCELAMENTO : pertence
    PAGAMENTO }o--|| PARCELA : paga
    PAGAMENTO ||--o| PERMUTA : pode_ser
    PERMUTA }o--|| PAGAMENTO : é
    NOTIFICACAO }o--|| USUARIO : para
    NOTIFICACAO }o--o{ PARCELA : alerta

    USUARIO {
        int id PK
        string email UK
        string senha
        string nome
        string tipoUsuario
        boolean ativo
        timestamp dataCadastro
    }

    PACIENTE {
        int id PK
        string nome
        string cpf UK
        string email
        string telefone
        date dataNascimento
        string endereco
        boolean ativo
        timestamp dataCadastro
    }

    HISTORICOCLINICO {
        int id PK
        int pacienteId FK
        string descricao
        timestamp data
        string observacoes
    }

    AGENDAMENTO {
        int id PK
        int pacienteId FK
        int usuarioId FK
        date data
        time hora
        string tipo
        string status
        string observacoes
        timestamp dataCadastro
    }

    PROCEDIMENTO {
        int id PK
        string nome
        string descricao
        decimal valorPadrao
    }

    DEBITO {
        int id PK
        int pacienteId FK
        int usuarioId FK
        timestamp data
        decimal valorTotal
        decimal valorPago
        decimal saldoPendente
        string status
        string observacoes
        timestamp dataCadastro
    }

    DEBITOPROCEDIMENTO 

```

---

### 3.2. Diagrama de Casos de Uso

#### Módulo Principal: Gestão Financeira e Administrativa

### 3.1. Diagrama ER

![Diagrama casos de uso 1](./images/casodeusoapresentacao.drawio.png)
![Diagrama casos de uso 2](./images/cdufcn.png)
![Diagrama casos de uso 3](./images/CDUgestaopacientesagendamentos.png)

O diagrama apresenta os principais casos de uso do módulo de gestão financeira, que é o módulo central do sistema. Os atores envolvidos são:

- **Usuário Profissional/Secretária**: Responsável pelas operações diárias de gestão administrativa e financeira. ("Profissional" refere-se ao dentista)

Os principais casos de uso incluem:

- **Registrar Débito**: Permite o registro de débitos de pacientes com associação a procedimentos realizados
- **Criar Parcelamento**: Cria acordos de parcelamento para débitos existentes
- **Registrar Pagamento**: Registra recebimento de pagamentos (especializado em pagamento comum e permuta)
- **Visualizar Débitos Pendentes**: Consulta débitos por paciente ou período
- **Gerar Notificações de Cobrança**: Cria alertas automáticos para cobranças vencidas
- **Visualizar Status Financeiro**: Dashboard com visão geral da situação financeira da clínica

---

### 3.3. Diagrama de Atividade

![Diagrama de atividade](./images/attcorreto.png)

O diagrama de atividade apresenta o fluxo principal do processo de cadastro de débito, que é uma das operações mais críticas do sistema. O processo segue os seguintes passos:

1. **Autenticação**: Usuário efetua login no sistema
2. **Navegação**: Acessa o menu e seleciona a opção "Registrar Débito"
3. **Busca de Paciente**: Sistema solicita identificação do paciente (CPF ou nome)
4. **Preenchimento de Dados**: Usuário insere valor total, procedimentos e observações
5. **Validação**: Sistema verifica campos obrigatórios e consistência de valores
6. **Verificação de Débito Existente**: Sistema identifica se paciente já possui débito pendente
7. **Persistência**: Dados são armazenados no banco de dados
8. **Notificação**: Sistema gera alerta interno sobre novo débito
9. **Confirmação**: Mensagem de sucesso é exibida ao usuário

---

### 3.4. Diagrama de Componentes

![diagrama de componentes](./images/componentes.png)

O sistema foi arquitetado em três camadas bem definidas:

**Camada de Apresentação (Frontend)**
- Responsável pela interface web com o usuário
- Desenvolvida em Next.js com componentes React responsivos
- Apresenta formulários para entrada de dados, dashboards para visualização e gráficos para análise
- Comunica-se exclusivamente com o Backend através de APIs REST

**Camada de Lógica de Negócio (Backend)**
- Implementada em Flask (Python)
- Processa todas as regras de negócio do sistema
- Valida dados recebidos do Frontend
- Gerencia autenticação e autorização de usuários
- Orquestra comunicação entre Frontend, Banco de Dados e serviços externos (Google Calendar)

**Camada de Persistência (Banco de Dados)**
- PostgreSQL como banco de dados relacional
- Armazena todas as informações do sistema
- Garante integridade, consistência e durabilidade dos dados através de princípios ACID
- Implementa índices para otimização de performance em consultas frequentes

A comunicação entre camadas é unidirecional: Frontend → Backend → Banco de Dados, garantindo separação de responsabilidades, segurança de dados e facilidade de manutenção.

---

## 4. Protótipo de Telas

### 4.1. Tela de Login

A tela inicial do sistema apresenta campos para email/CPF e senha, com opção de "Lembrar de mim" e link de recuperação de senha. Logo da clínica é exibida no topo, reforçando identidade visual. A tela é responsiva e funciona em dispositivos móveis.

### 4.2. Dashboard Principal

O dashboard apresenta:
- **Resumo do Dia**: Agendamentos programados, pacientes a atender
- **Indicadores Financeiros**: Total de débitos pendentes, previsão de receita do mês
- **Notificações Internas**: Alertas sobre cobranças vencidas, lembretes de procedimentos
- **Gráficos de Ocupação**: Taxa de ocupação de horários no mês
- **Atalhos Rápidos**: Botões para criar novo agendamento, registrar débito, buscar paciente

### 4.3. Tela de Gestão de Pacientes

Apresenta:
- Lista de pacientes com opções de busca (nome, CPF)
- Informações básicas: nome, contato, data de nascimento
- Botões de ação: Visualizar, Editar, Deletar
- Ao selecionar um paciente, exibe:
  - Histórico clínico completo
  - Débitos pendentes
  - Agendamentos futuros
  - Notas e observações

### 4.4. Tela de Agendamento

Layout em calendário com:
- Visualização de semana/mês
- Horários disponíveis destacados
- Botão para criar novo agendamento
- Pop-up para seleção de paciente, data, hora e tipo de procedimento
- Integração visual com Google Calendar (quando sincronizado)

### 4.5. Tela de Controle Financeiro

Exibe:
- Formulário para registrar novo débito
- Lista de débitos pendentes por paciente
- Opção para criar parcelamento
- Registro de pagamentos com campos para:
  - Valor pago
  - Data de pagamento
  - Método (dinheiro, cartão, transferência, permuta)
- Gráficos de fluxo de caixa
- Relatório de inadimplência

### 4.6. Tela de Notificações

Apresenta:
- Centro de notificações centralizado
- Filtros por tipo (cobrança, agendamento, procedimento)
- Marcação de notificações como lidas
- Histórico de notificações com data e hora
- Opções de ação rápida (registrar pagamento, visualizar paciente)

---

## 5. Diagrama de Navegação de Tela

Diagrama 5

O fluxo de navegação do sistema segue a seguinte estrutura:

1. **Tela de Login** → Autenticação de usuário
   - Sucesso → Dashboard Principal
   - Falha → Mensagem de erro

2. **Dashboard Principal** → Hub central com atalhos para:
   - Gestão de Pacientes
   - Gestão de Agendamentos
   - Controle Financeiro
   - Notificações
   - Relatórios

3. **Gestão de Pacientes**
   - Lista de Pacientes → Detalhes do Paciente → Histórico Clínico
   - Novo Paciente → Formulário de Cadastro

4. **Gestão de Agendamentos**
   - Visualizar Calendário → Criar Agendamento
   - Editar Agendamento
   - Cancelar Agendamento

5. **Controle Financeiro**
   - Registrar Débito → Buscar Paciente → Preencher Formulário
   - Visualizar Débitos → Criar Parcelamento → Definir Parcelas
   - Registrar Pagamento → Confirmar Transação

6. **Notificações**
   - Centro de Notificações → Detalhes da Notificação → Ação (se aplicável)

7. **Relatórios**
   - Seleção de Período → Tipo de Relatório → Visualizar/Exportar

Todas as telas incluem:
- Menu lateral fixo para navegação rápida
- Breadcrumb para identificar localização no sistema
- Botão de logout no topo direito
- Indicador de conexão e status do usuário

---

## 6. Anexos

### 6.1. Especificação de Tecnologias

**Frontend**
- Next.js 14+ (framework React)
- TypeScript para tipagem estática
- TailwindCSS para styling
- Axios para requisições HTTP
- Chart.js ou Recharts para visualização de dados
- React Calendar para interface de agendamento

**Backend**
- Flask (microframework Python)
- SQLAlchemy para ORM
- Flask-JWT-Extended para autenticação
- Python-dotenv para variáveis de ambiente
- Requests para comunicação com APIs externas

**Banco de Dados**
- PostgreSQL 14+
- Redis para cache (opcional, para melhor performance)

**Infra e DevOps**
- Docker para containerização
- Docker Compose para orquestração local
- GitHub para versionamento
- CI/CD com GitHub Actions (opcional)

**Integrações Externas**
- Google Calendar API (OAuth 2.0)
- Serviços de email (para notificações)

### 6.2. Glossário de Termos

- **Débito**: Valor devido pelo paciente à clínica por procedimentos realizados
- **Parcelamento**: Divisão de um débito em várias parcelas com datas específicas de vencimento
- **Permuta**: Troca de serviço odontológico por outro produto ou serviço
- **Procedimento**: Serviço odontológico oferecido pela clínica (limpeza, restauração, etc.)
- **Inadimplência**: Situação quando o paciente não efetua o pagamento em data acertada
- **Notificação**: Alerta automático gerado pelo sistema sobre eventos relevantes
- **Dashboard**: Painel de controle com visualização resumida de informações principais

### 6.3. Cronograma de Desenvolvimento

| Atividade | Mês 1 | Mês 2 | Mês 3 | Mês 4 | Mês 5 | Mês 6 |
|-----------|-------|-------|-------|-------|-------|-------|
| Setup inicial do projeto | X | X | | | | |
| Desenvolvimento do Frontend | | X | X | X | | |
| Desenvolvimento do Backend | | X | X | X | | |
| Integração com Google Calendar | | | X | X | | |
| Implementação de Segurança/LGPD | | | X | X | X | |
| Testes Funcionais | | | | X | X | |
| Testes de Usabilidade | | | | | X | |
| Deploy e Documentação | | | | | X | X |

### 6.4. Casos de Teste Principais

**Teste CT-001: Registrar Débito**
- Pré-condição: Usuário autenticado, paciente existente no sistema
- Passos: 1) Aceder menu; 2) Selecionar "Registrar Débito"; 3) Buscar paciente; 4) Preencher valores e procedimentos; 5) Confirmar
- Resultado esperado: Débito registrado no banco de dados, notificação interna gerada

**Teste CT-002: Criar Parcelamento**
- Pré-condição: Débito existente pendente
- Passos: 1) Selecionar débito; 2) Clicar "Criar Parcelamento"; 3) Definir quantidade de parcelas; 4) Confirmar datas
- Resultado esperado: Parcelas criadas com datas de vencimento calculadas automaticamente

**Teste CT-003: Sincronização com Google Calendar**
- Pré-condição: Conta Google conectada, novo agendamento criado
- Passos: 1) Criar novo agendamento no sistema; 2) Verificar Google Calendar
- Resultado esperado: Evento aparece no Google Calendar em tempo real

**Teste CT-004: Validação de Segurança de Dados**
- Pré-condição: Dados de pacientes no sistema
- Passos: 1) Tentar acessar dados com usuário não autenticado; 2) Tentar ver dados de outro usuário
- Resultado esperado: Acesso negado, log de tentativa registrado

### 6.5. Estrutura de Pastas do Projeto

```
projeto-clinica-odontologica/
├── frontend/
│   ├── components/
│   │   ├── Dashboard
│   │   ├── Pacientes
│   │   ├── Agendamentos
│   │   ├── Financeiro
│   │   └── Notificacoes
│   ├── pages/
│   ├── styles/
│   └── utils/
├── backend/
│   ├── app/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── services/
│   │   └── schemas/
│   ├── migrations/
│   └── config/
├── database/
│   └── schema.sql
├── docker-compose.yml
└── README.md
```

### 6.6. Documentação de APIs

**POST /api/pacientes**
- Descrição: Criar novo paciente
- Body: { nome, cpf, email, telefone, dataNascimento }
- Response: { id, message }

**GET /api/pacientes/:id**
- Descrição: Obter detalhes de um paciente
- Response: { id, nome, cpf, contato, debitos, agendamentos }

**POST /api/debitos**
- Descrição: Registrar novo débito
- Body: { pacienteId, valor, descricao, procedimentos }
- Response: { debitoId, message }

**POST /api/agendamentos**
- Descrição: Criar novo agendamento
- Body: { pacienteId, data, hora, tipo, observacoes }
- Response: { agendamentoId, sincronizadoGoogle }

**GET /api/notificacoes**
- Descrição: Listar notificações do usuário
- Response: [{ id, tipo, mensagem, data, lida }]

---

## Conclusão

Este documento apresenta a especificação técnica completa para o desenvolvimento do Sistema para Gestão de Clínicas Odontológicas. A solução proposta busca preencher lacunas significativas nos softwares atualmente disponíveis, oferecendo uma plataforma integrada, intuitiva e segura que atenda às necessidades específicas das clínicas odontológicas brasileiras.

Com foco em automação de processos, segurança de dados e conformidade regulatória, o sistema está posicionado para melhorar significativamente a eficiência operacional, a qualidade do atendimento e a gestão financeira das clínicas que o adotarem.