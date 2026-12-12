"use client";

import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";

export type Locale = "pt-BR" | "en";
const LOCALE_STORAGE_KEY = "nexus.locale";

const portugueseCopy: Record<string, string> = {
	"No rush to be productive.": "Produtividade sem pressa.",
	"Organize projects and keep track of what needs your attention.":
		"Organize seus projetos e acompanhe o que precisa da sua atenção.",
	"Checking your session…": "Verificando sua sessão…",
	"Loading your workspaces…": "Carregando seus espaços…",
	"Your projects": "Seus projetos",
	"Your workspace is private to your account.":
		"Seu espaço de trabalho é privado.",
	"Create your private workspace": "Crie seu espaço de trabalho",
	"Your private workspace holds your projects, calendar, and spreadsheets. You can add your first project after creating it.":
		"Seu espaço de trabalho é privado e reúne projetos, agenda e planilhas. Depois de criar o espaço, você pode adicionar seu primeiro projeto.",
	"Example: Personal workspace": "Exemplo: Meu espaço pessoal",
	"Create workspace": "Criar espaço",
	"Creating workspace…": "Criando espaço…",
	"Workspace name": "Nome do espaço",
	"Choose a workspace to see its projects.":
		"Escolha um espaço para ver seus projetos.",
	"Loading projects…": "Carregando projetos…",
	"This workspace has no projects yet. Create your first project to get started.":
		"Este espaço ainda não tem projetos. Crie seu primeiro projeto para começar.",
	"Project details": "Detalhes do projeto",
	"Loading project details…": "Carregando detalhes do projeto…",
	"Select a project to see its details.":
		"Selecione um projeto para ver os detalhes.",
	"Project name": "Nome do projeto",
	"Save project": "Salvar projeto",
	"Saving…": "Salvando…",
	"Create a project": "Criar projeto",
	"Create project": "Criar projeto",
	"Creating project…": "Criando projeto…",
	"You are signed in": "Você está conectado",
	"Sign out": "Sair",
	"Signing out…": "Saindo…",
	"Account access": "Acesso à conta",
	"Sign in": "Entrar",
	Profile: "Perfil",
	"Your profile": "Seu perfil",
	"Display name": "Nome de exibição",
	"This name appears in your workspace.":
		"Este nome aparece no seu espaço de trabalho.",
	"Enter your name": "Digite seu nome",
	"Leave blank to use your email address.":
		"Deixe em branco para usar seu e-mail.",
	"Save changes": "Salvar alterações",
	"Profile updated.": "Perfil atualizado.",
	"Profile photo": "Foto de perfil",
	"Use a JPEG, PNG, or WebP image up to 2 MiB.":
		"Use uma imagem JPEG, PNG ou WebP de até 2 MiB.",
	"Choose a profile photo": "Escolher uma foto de perfil",
	"Loading profile photo": "Carregando foto de perfil.",
	"Choose a JPEG, PNG, or WebP image.": "Escolha uma imagem JPEG, PNG ou WebP.",
	"The photo must be 2 MiB or smaller.": "A foto deve ter no máximo 2 MiB.",
	"Choose a valid JPEG, PNG, or WebP image.":
		"Escolha uma imagem JPEG, PNG ou WebP válida.",
	"Unfoldd could not load your profile photo. Try again later.":
		"Não foi possível carregar sua foto de perfil. Tente novamente mais tarde.",
	"Unfoldd could not save your profile photo. Try again later.":
		"Não foi possível salvar sua foto de perfil. Tente novamente mais tarde.",
	"Unfoldd could not confirm the photo update. Reload your profile before trying again.":
		"Não foi possível confirmar a foto. Recarregue seu perfil antes de tentar novamente.",
	"Profile photo updated.": "Foto de perfil atualizada.",
	"Remove photo": "Remover foto",
	"Confirm profile photo removal": "Confirmar remoção da foto de perfil",
	"Remove this photo from your profile?": "Remover esta foto do seu perfil?",
	"Removing photo": "Removendo foto",
	"Profile photo removed.": "Foto de perfil removida.",
	"Unfoldd could not remove your profile photo. Try again later.":
		"Não foi possível remover sua foto de perfil. Tente novamente mais tarde.",
	"Unfoldd could not confirm the photo removal. Reload your profile before trying again.":
		"Não foi possível confirmar a remoção da foto. Recarregue seu perfil antes de tentar novamente.",
	"Enter a name from 1 to 80 characters.":
		"Digite um nome com até 80 caracteres.",
	"Unfoldd could not save your profile. Try again later.":
		"Não foi possível salvar seu perfil. Tente novamente mais tarde.",
	"Unfoldd could not confirm the profile update. Reload your profile before trying again.":
		"Não foi possível confirmar a atualização. Recarregue seu perfil antes de tentar novamente.",
	"Create account": "Criar conta",
	"Email address": "E-mail",
	Password: "Senha",
	"Use at least 12 characters. The API also limits passwords to 128 UTF-8 bytes.":
		"Use pelo menos 12 caracteres. A senha também deve ter até 128 bytes UTF-8.",
	"Creating account…": "Criando conta…",
	"Signing in…": "Entrando…",
	"Your account was created. Sign in to continue.":
		"Sua conta foi criada. Entre para continuar.",
	"You are signed out.": "Você saiu da sua conta.",
	"Your session expired. Sign in again to continue.":
		"Sua sessão expirou. Entre novamente para continuar.",
	"Unfoldd could not check your session. Check your connection and try again.":
		"Não foi possível verificar sua sessão. Confira a conexão e tente novamente.",
	"Unfoldd could not reach the API. Check your connection and try again.":
		"Não foi possível conectar ao serviço. Confira a conexão e tente novamente.",
	"Unfoldd could not complete the request. Try again later.":
		"Não foi possível concluir a solicitação. Tente novamente mais tarde.",
	"Unfoldd could not load your workspaces. Check your connection and try again.":
		"Não foi possível carregar seus espaços. Confira a conexão e tente novamente.",
	"Unfoldd could not load these projects. Check workspace access or your connection, then try again.":
		"Não foi possível carregar os projetos. Confira o acesso ao espaço e a conexão.",
	"Unfoldd could not load this project. Check workspace access or your connection, then try again.":
		"Não foi possível carregar este projeto. Confira o acesso ao espaço e a conexão.",
	"Try again": "Tentar novamente",
	"Your work, in focus": "Seu trabalho em foco",
	"A calm overview of what is moving, what is next, and where to continue.":
		"Uma visão clara do que está avançando e do próximo passo.",
	Home: "Início",
	Projects: "Projetos",
	Calendar: "Agenda",
	Today: "Hoje",
	"Delete project": "Excluir projeto",
	"Project deleted.": "Projeto excluído.",
	"This also permanently deletes all its tasks.":
		"Todas as tarefas deste projeto também serão excluídas permanentemente.",
	"Unfoldd could not confirm whether the project was deleted. Check the project list before trying again.":
		"Não foi possível confirmar a exclusão do projeto. Confira a lista antes de tentar novamente.",
	"Delete event": "Excluir evento",
	"Event deleted.": "Evento excluído.",
	"Unfoldd could not confirm whether the event was deleted. Refreshing the calendar.":
		"Não foi possível confirmar a exclusão do evento. Atualizando a agenda.",
	"Delete spreadsheet": "Excluir planilha",
	"Spreadsheet deleted.": "Planilha excluída.",
	"This also permanently deletes all its columns and rows.":
		"Todas as colunas e linhas desta planilha também serão excluídas permanentemente.",
	"Unfoldd could not confirm whether the spreadsheet was deleted. Check the list before trying again.":
		"Não foi possível confirmar a exclusão da planilha. Confira a lista antes de tentar novamente.",
	"Smart tables": "Planilhas",
	"What would you like to work on today?": "O que você quer fazer hoje?",
	"Organize tasks and track progress.":
		"Organize tarefas e acompanhe o progresso.",
	"Track lists, dates, and numbers.": "Acompanhe listas, datas e valores.",
	"See when your tasks are due.": "Confira os prazos das suas tarefas.",
	"Get a summary of your tasks.": "Veja um resumo das suas tarefas.",
	"Your spreadsheets": "Suas planilhas",
	"Organize lists and numbers in one place.":
		"Organize listas e valores em um só lugar.",
	"Open spreadsheet": "Abrir planilha",
	"New spreadsheet": "Nova planilha",
	"Create your first spreadsheet": "Crie sua primeira planilha",
	"Start with a name, such as Monthly expenses. Then add columns and fill in your first row.":
		"Comece com um nome, como Despesas do mês. Depois adicione colunas e preencha a primeira linha.",
	"Spreadsheet name": "Nome da planilha",
	"e.g. Monthly expenses": "Ex.: Despesas do mês",
	"Create spreadsheet": "Criar planilha",
	"Add a column for each kind of information you want to track, such as Description or Amount.":
		"Adicione uma coluna para cada informação que quer acompanhar, como Descrição ou Valor.",
	"Set up columns": "Configure as colunas",
	"Manage columns": "Gerenciar colunas",
	"Spreadsheet data": "Dados da planilha",
	"Close row editor": "Fechar editor de linha",
	"Column filter active": "Filtro por coluna ativo",
	"Your first row goes here. Add it above or import rows from a CSV file.":
		"Sua primeira linha vai aparecer aqui. Adicione uma linha acima ou importe um arquivo CSV.",
	"CSV files": "Importar ou exportar CSV",
	Assistant: "Assistente",
	"Workspace assistant": "Assistente do espaço",
	"Read-only summary": "Resumo somente leitura",
	"A read-only snapshot of the selected workspace's tasks.":
		"Um resumo somente leitura das tarefas do espaço selecionado.",
	"Refresh summary": "Atualizar resumo",
	"Updating summary…": "Atualizando resumo…",
	"Loading assistant summary…": "Carregando resumo do assistente…",
	"Unfoldd could not load the assistant summary. Try again.":
		"Não foi possível carregar o resumo do assistente. Tente novamente.",
	"Workspace summary": "Resumo do espaço",
	"The selected workspace has no tasks yet.":
		"O espaço selecionado ainda não tem tarefas.",
	"This summary is advisory and does not change your tasks.":
		"Este resumo é apenas uma orientação e não altera suas tarefas.",
	"Suggested tasks": "Tarefas sugeridas",
	"No suggestions are available for this workspace right now.":
		"Não há sugestões disponíveis para este espaço no momento.",
	", with zero as the baseline. The table below provides the same data as text.":
		", com zero como referência. A tabela abaixo apresenta os mesmos dados em texto.",
	"Accessible values for the": "Valores acessíveis para",
	Actions: "Ações",
	Bar: "Barra",
	"Bars share a scale from": "As barras usam a mesma escala a partir de",
	"CSV files up to 64 KiB with 1 to 100 data rows are supported. The file is read in this browser and sent only after confirmation.":
		"São aceitos arquivos CSV de até 64 KiB, com 1 a 100 linhas de dados. O arquivo é lido neste navegador e enviado somente após a confirmação.",
	"Calendar view": "Visualização da agenda",
	"Cancel edit": "Cancelar edição",
	"Column mode": "Modo da coluna",
	"Columns for": "Colunas de",
	Delete: "Excluir",
	Edit: "Editar",
	Move: "Mover",
	"Drag task cards between columns to change status.":
		"Arraste os cartões entre colunas para alterar o status.",
	"Preview for": "Prévia de",
	"Previewing the first": "Exibindo uma prévia das primeiras",
	Row: "Linha",
	Rows: "Linhas",
	Tasks: "Tarefas",
	"Task due": "Tarefa com prazo",
	Events: "Eventos",
	"Typed filter active on": "Filtro por tipo ativo em",
	"by row": "por linha",
	"horizontal bar chart": "gráfico de barras horizontal",
	of: "de",
	"rows.": "linhas.",
	to: "a",
	"valid rows.": "linhas válidas.",
	Workspace: "Espaço de trabalho",
	"Workspace menu": "Menu do espaço",
	"Main navigation": "Navegação principal",
	"Workspace modules": "Módulos do espaço",
	"Coming soon": "Em breve",
	Finance: "Financeiro",
	"Financial overview": "Resumo financeiro",
	"A clearer view of your money.": "Uma visão mais clara do seu dinheiro.",
	"Track income and expenses in one place.":
		"Acompanhe receitas e despesas em um só lugar.",
	"Track income and expenses.": "Acompanhe receitas e despesas.",
	"New transaction": "Novo lançamento",
	"Income this month": "Receitas do mês",
	"Expenses this month": "Despesas do mês",
	"Income this day": "Receitas do dia",
	"Expenses this day": "Despesas do dia",
	"Income this week": "Receitas da semana",
	"Expenses this week": "Despesas da semana",
	"Finance period": "Período financeiro",
	"Previous period": "Período anterior",
	"Next period": "Próximo período",
	Schedule: "Frequência",
	"One-time entry": "Lançamento avulso",
	"Fixed monthly entry": "Lançamento fixo mensal",
	"Amount per installment (BRL)": "Valor por parcela (BRL)",
	"Number of installments": "Quantidade de parcelas",
	"First installment date": "Data da primeira parcela",
	"One entry per month starting on the selected date. Edit or delete each entry separately.":
		"Um lançamento por mês a partir da data escolhida. Você pode editar ou excluir cada parcela separadamente.",
	"{count} × {amount} · Total: {total}": "{count} × {amount} · Total: {total}",
	"Enter a number of installments from 2 to 120.": "Informe de 2 a 120 parcelas.",
	"Installments saved.": "Parcelas salvas.",
	"Choose or type a category": "Escolha ou digite uma categoria",
	Salary: "Salário",
	Freelance: "Freelance",
	"Rent received": "Aluguel recebido",
	"Other income": "Outras receitas",
	Subscriptions: "Assinaturas",
	Groceries: "Mercado",
	Housing: "Moradia",
	Transport: "Transporte",
	Health: "Saúde",
	Education: "Educação",
	Leisure: "Lazer",
	"Income and expenses over time": "Receitas e despesas ao longo do tempo",
	"Six months up to the month in view, including scheduled entries.":
		"Seis meses até o mês selecionado, incluindo os lançamentos previstos.",
	"Add a transaction in this range to see your trend.":
		"Adicione um lançamento nesse intervalo para ver a evolução.",
	"View chart values": "Ver valores do gráfico",
	Balance: "Saldo",
	"All transactions": "Todos os lançamentos",
	Expenses: "Despesas",
	Expense: "Despesa",
	Income: "Receita",
	"Transaction type": "Tipo de lançamento",
	"Amount (BRL)": "Valor (BRL)",
	Category: "Categoria",
	"e.g. Food": "Ex.: alimentação",
	"Description (optional)": "Descrição (opcional)",
	"A short note": "Uma observação breve",
	"Save transaction": "Salvar lançamento",
	"Saving transaction...": "Salvando lançamento...",
	"Edit transaction": "Editar lançamento",
	"Update transaction": "Atualizar lançamento",
	"Add a transaction": "Adicionar lançamento",
	"Check the amount, category, and date, then try again.":
		"Confira o valor, a categoria e a data e tente novamente.",
	"Transaction updated.": "Lançamento atualizado.",
	"Transaction saved.": "Lançamento salvo.",
	"Unfoldd could not save this transaction. Check the fields and try again.":
		"Não foi possível salvar este lançamento. Confira os campos e tente novamente.",
	"Unfoldd could not confirm whether this transaction was saved. Refresh the list before trying again.":
		"Não foi possível confirmar se o lançamento foi salvo. Atualize a lista antes de tentar novamente.",
	"Transaction deleted.": "Lançamento excluído.",
	"Unfoldd could not delete this transaction. Refresh the list and try again.":
		"Não foi possível excluir este lançamento. Atualize a lista e tente novamente.",
	"Unfoldd could not confirm whether this transaction was deleted. Refresh the list before trying again.":
		"Não foi possível confirmar se o lançamento foi excluído. Atualize a lista antes de tentar novamente.",
	"Delete transaction": "Excluir lançamento",
	"This transaction will be permanently deleted.":
		"Este lançamento será excluído permanentemente.",
	Transactions: "Lançamentos",
	"Your activity": "Suas movimentações",
	"Previous month": "Mês anterior",
	"Next month": "Próximo mês",
	"Current month": "Mês atual",
	"Filter transactions": "Filtrar lançamentos",
	"Loading transactions": "Carregando lançamentos",
	"Unfoldd could not load these transactions. Check workspace access or your connection, then try again.":
		"Não foi possível carregar os lançamentos. Confira seu acesso ao espaço e a conexão e tente novamente.",
	"No transactions in this period.": "Nenhum lançamento neste período.",
	"No matching transactions.": "Nenhum lançamento corresponde a este filtro.",
	"Add an income or expense to see it here and update your summary.":
		"Adicione uma receita ou despesa para vê-la aqui e atualizar o resumo.",
	"Add your first transaction": "Adicionar primeiro lançamento",
	"Hide sidebar": "Ocultar menu lateral",
	"Show sidebar": "Mostrar menu lateral",
	Theme: "Tema",
	"Dark theme": "Tema escuro",
	"Light theme": "Tema claro",
	"Switch to dark theme": "Ativar tema escuro",
	"Switch to light theme": "Ativar tema claro",
	"Assistant conversations": "Conversas com o assistente",
	Conversations: "Conversas",
	"Your assistant conversations will appear here.":
		"Suas conversas com o assistente aparecerão aqui.",
	"No conversations yet": "Nenhuma conversa por enquanto",
	"Open navigation": "Abrir navegação",
	"Close navigation": "Fechar navegação",
	"Select workspace": "Selecionar espaço",
	"Welcome back": "Boas-vindas de volta",
	"Workspace overview": "Visão geral do espaço",
	"Jump back into a project": "Volte a um projeto",
	"No projects yet": "Nenhum projeto por enquanto",
	"Create your first project to get started.":
		"Crie seu primeiro projeto para começar.",
	"View all projects": "Ver todos os projetos",
	Language: "Idioma",
	Português: "Português",
	English: "English",
	"Welcome to Unfoldd": "Boas-vindas ao Unfoldd",
	"One clear place for your plans, projects, and progress.":
		"Um espaço claro para seus planos, projetos e progresso.",
	"Your workspace, at a glance": "Seu espaço em uma visão",
	"Projects and tasks": "Projetos e tarefas",
	"Calendar and deadlines": "Agenda e prazos",
	"Flexible spreadsheets": "Planilhas flexíveis",
	"A thoughtful space to plan work, follow progress, and focus on what matters.":
		"Um espaço para planejar, acompanhar o progresso e focar no que importa.",
	"A thoughtful workspace for plans, projects, and progress.":
		"Um espaço de trabalho para planos, projetos e progresso.",
	"Analytics lookup failed.": "Falha ao carregar as análises.",
	"Analytics response was invalid.": "A resposta das análises é inválida.",
	"Blank (not plotted)": "Em branco (não exibido no gráfico)",
	"CSV download started.": "O download do CSV começou.",
	"CSV files must be 64 KiB or smaller.":
		"Os arquivos CSV devem ter até 64 KiB.",
	"CSV import outcome is uncertain.":
		"Não foi possível confirmar o resultado da importação CSV.",
	"Check the column name and type, then try again.":
		"Confira o nome e o tipo da coluna e tente novamente.",
	"Check the event title and date, then try again.":
		"Confira o título e a data do evento e tente novamente.",
	"Check the row values and try again.":
		"Confira os valores da linha e tente novamente.",
	"Check the table name and try again.":
		"Confira o nome da planilha e tente novamente.",
	"Choose true or false to filter this column.":
		"Escolha verdadeiro ou falso para filtrar esta coluna.",
	"Column created.": "Coluna criada.",
	"Creating column…": "Criando coluna…",
	"Creating row…": "Criando linha…",
	"Delete this row? This action cannot be undone.":
		"Excluir esta linha? Esta ação não pode ser desfeita.",
	"Enter a column name from 1 to 100 characters and a supported type.":
		"Digite um nome de coluna com 1 a 100 caracteres e escolha um tipo válido.",
	"Enter a finite number to filter this column.":
		"Digite um número finito para filtrar esta coluna.",
	"Enter a formula or use Clear formula to remove it.":
		"Digite uma fórmula ou use Limpar fórmula para removê-la.",
	"Enter a table name from 1 to 100 characters.":
		"Digite um nome de planilha com 1 a 100 caracteres.",
	"Enter a valid date to filter this column.":
		"Digite uma data válida para filtrar esta coluna.",
	"Event created.": "Evento criado.",
	"Event lookup failed.": "Falha ao carregar o evento.",
	"Event response was invalid.": "A resposta do evento é inválida.",
	"Importing rows…": "Importando linhas…",
	"Unfoldd could not confirm whether the column was created. Refreshing the list before another attempt.":
		"Não foi possível confirmar a criação da coluna. Atualizando a lista antes de tentar novamente.",
	"Unfoldd could not confirm whether the formula was saved. The column list was refreshed; review the saved formula before retrying.":
		"Não foi possível confirmar se a fórmula foi salva. A lista de colunas foi atualizada; confira a fórmula antes de tentar novamente.",
	"Unfoldd could not confirm whether the import completed. The row list was refreshed; select and review the file again before another attempt.":
		"Não foi possível confirmar a importação. A lista de linhas foi atualizada; selecione e revise o arquivo antes de tentar novamente.",
	"Unfoldd could not confirm whether the row was deleted. Refreshing the list before another attempt.":
		"Não foi possível confirmar a exclusão da linha. Atualizando a lista antes de tentar novamente.",
	"Unfoldd could not confirm whether the table was created. Refreshing the list before another attempt.":
		"Não foi possível confirmar a criação da planilha. Atualizando a lista antes de tentar novamente.",
	"Unfoldd could not prepare the CSV download.":
		"Não foi possível preparar o download do CSV.",
	"Unfoldd could not sign you out. Try again.":
		"Não foi possível sair da sua conta. Tente novamente.",
	"Unfoldd received an invalid sign-in response. Try again.":
		"O serviço retornou uma resposta de acesso inválida. Tente novamente.",
	"Unfoldd received an invalid workspace response. Try again.":
		"O serviço retornou uma resposta de espaço inválida. Tente novamente.",
	"Optional text": "Texto opcional",
	"Project detail response was invalid.":
		"A resposta dos detalhes do projeto é inválida.",
	"Project details could not be loaded.":
		"Não foi possível carregar os detalhes do projeto.",
	"Project lookup failed.": "Falha ao carregar o projeto.",
	"Project response was invalid.": "A resposta do projeto é inválida.",
	"Row created.": "Linha criada.",
	"Row deleted.": "Linha excluída.",
	"Row updated.": "Linha atualizada.",
	"Saving row…": "Salvando linha…",
	"Session expired.": "A sessão expirou.",
	"Session lookup failed.": "Falha ao verificar a sessão.",
	"Session response was invalid.": "A resposta da sessão é inválida.",
	"Table columns lookup failed.": "Falha ao carregar as colunas da planilha.",
	"Table columns response was invalid.":
		"A resposta das colunas da planilha é inválida.",
	"Table created.": "Planilha criada.",
	"Table lookup failed.": "Falha ao carregar a planilha.",
	"Table response was invalid.": "A resposta da planilha é inválida.",
	"Table rows lookup failed.": "Falha ao carregar as linhas da planilha.",
	"Table rows response was invalid.":
		"A resposta das linhas da planilha é inválida.",
	"Task detail response was invalid.":
		"A resposta dos detalhes da tarefa é inválida.",
	"Task details could not be loaded.":
		"Não foi possível carregar os detalhes da tarefa.",
	"Task list could not be loaded.":
		"Não foi possível carregar a lista de tarefas.",
	"Task list response was invalid.":
		"A resposta da lista de tarefas é inválida.",
	"Task lookup failed.": "Falha ao carregar a tarefa.",
	"Task response was invalid.": "A resposta da tarefa é inválida.",
	"The API rejected this CSV import. Review the file and try again.":
		"A API recusou esta importação CSV. Revise o arquivo e tente novamente.",
	"The CSV file could not be read.": "Não foi possível ler o arquivo CSV.",
	"This formula column is no longer available in this workspace.":
		"Esta coluna de fórmula não está mais disponível neste espaço.",
	"This row is no longer available.": "Esta linha não está mais disponível.",
	"This row or table is no longer available in this workspace.":
		"Esta linha ou planilha não está mais disponível neste espaço.",
	"This table is no longer available in this workspace.":
		"Esta planilha não está mais disponível neste espaço.",
	"This table is no longer available.":
		"Esta planilha não está mais disponível.",
	"This workspace is no longer available.":
		"Este espaço não está mais disponível.",
	"Workspace is no longer available.": "O espaço não está mais disponível.",
	"Workspace lookup failed.": "Falha ao carregar o espaço.",
	"Workspace response was invalid.": "A resposta do espaço é inválida.",
	"Check your email and password requirements, then try again.":
		"Confira o e-mail e os requisitos da senha e tente novamente.",
	"The email or password is incorrect.":
		"O e-mail ou a senha estão incorretos.",
	"An account with this email already exists. Try signing in.":
		"Já existe uma conta com este e-mail. Tente entrar.",
	"There have been too many attempts. Wait a moment and try again.":
		"Muitas tentativas. Aguarde um pouco e tente novamente.",
	"Enter a workspace name from 1 to 100 characters.":
		"Digite um nome de espaço com 1 a 100 caracteres.",
	"Unfoldd could not create the workspace. Try again later.":
		"Não foi possível criar o espaço. Tente novamente mais tarde.",
	"This workspace is no longer available. Reload your workspaces and try again.":
		"Este espaço não está mais disponível. Recarregue a lista e tente novamente.",
	"Enter a project name from 1 to 100 characters.":
		"Digite um nome de projeto com 1 a 100 caracteres.",
	"Unfoldd could not create the project. Try again later.":
		"Não foi possível criar o projeto. Tente novamente mais tarde.",
	"Unfoldd could not confirm whether project creation completed. Refresh the list before trying again.":
		"Não foi possível confirmar a criação. Atualize a lista antes de tentar novamente.",
	"This project is no longer available in this workspace.":
		"Este projeto não está mais disponível neste espaço.",
	"Unfoldd could not update the project. Try again later.":
		"Não foi possível atualizar o projeto. Tente novamente mais tarde.",
	"Unfoldd could not confirm whether the update completed. Refresh the project before trying again.":
		"Não foi possível confirmar a atualização. Recarregue o projeto antes de tentar novamente.",
	"Project name updated.": "Nome do projeto atualizado.",
	"Loading tables…": "Carregando planilhas…",
	"Workspace tables": "Planilhas do espaço",
	"Workspace calendar": "Agenda do espaço",
	"Workspace progress": "Progresso do espaço",
	"Workspace task analytics": "Análises de tarefas do espaço",
	"Workspace projects": "Projetos do espaço",
	"Workspace task dashboard": "Painel de tarefas do espaço",
	"All projects": "Todos os projetos",
	"Total tasks": "Total de tarefas",
	"Completion rate": "Taxa de conclusão",
	"Overdue tasks": "Tarefas atrasadas",
	"Refresh progress": "Atualizar progresso",
	"Refresh calendar": "Atualizar agenda",
	Month: "Mês",
	"Tasks created": "Tarefas criadas",
	"Task creation activity": "Atividade de criação de tarefas",
	"Monthly task creation counts for the selected range":
		"Quantidade mensal de tarefas criadas no período selecionado",
	"Activity range": "Período da atividade",
	"3 months": "3 meses",
	"6 months": "6 meses",
	"12 months": "12 meses",
	"Project filter": "Filtro de projeto",
	"Loading workspace analytics…": "Carregando análises do espaço…",
	"Unfoldd could not load workspace analytics. Check your connection and try again.":
		"Não foi possível carregar as análises. Confira a conexão e tente novamente.",
	"Loading calendar tasks…": "Carregando tarefas da agenda…",
	"Unfoldd could not load calendar tasks. Check your connection and try again.":
		"Não foi possível carregar a agenda. Confira a conexão e tente novamente.",
	"Loading tasks…": "Carregando tarefas…",
	"Loading task details…": "Carregando detalhes da tarefa…",
	"Unfoldd could not load tasks. Check project access or your connection, then try again.":
		"Não foi possível carregar as tarefas. Confira o acesso ao projeto e a conexão.",
	"Unfoldd could not load this task. Check project access or your connection, then try again.":
		"Não foi possível carregar esta tarefa. Confira o acesso ao projeto e a conexão.",
	"Task details": "Detalhes da tarefa",
	"Task title": "Título da tarefa",
	"Create task": "Criar tarefa",
	"Creating task…": "Criando tarefa…",
	"Save task": "Salvar tarefa",
	"Saving task…": "Salvando tarefa…",
	"Delete task": "Excluir tarefa",
	"Task deleted.": "Tarefa excluída.",
	"Task updated.": "Tarefa atualizada.",
	"No tasks": "Nenhuma tarefa",
	"No due date": "Sem prazo",
	"Due date (optional)": "Prazo (opcional)",
	Priority: "Prioridade",
	Status: "Status",
	"To do": "A fazer",
	"In progress": "Em andamento",
	Done: "Concluído",
	Low: "Baixa",
	Medium: "Média",
	High: "Alta",
	"Enter a task title from 1 to 200 characters.":
		"Digite um título de tarefa com 1 a 200 caracteres.",
	"Check the title, status, priority, and due date.":
		"Confira o título, o status, a prioridade e o prazo.",
	"Unfoldd could not create the task. Try again later.":
		"Não foi possível criar a tarefa. Tente novamente mais tarde.",
	"Unfoldd could not update the task. Try again later.":
		"Não foi possível atualizar a tarefa. Tente novamente mais tarde.",
	"Unfoldd could not delete the task. Try again later.":
		"Não foi possível excluir a tarefa. Tente novamente mais tarde.",
	"Unfoldd could not move this task. Try again later.":
		"Não foi possível mover a tarefa. Tente novamente mais tarde.",
	"This task is no longer available in this project.":
		"Esta tarefa não está mais disponível neste projeto.",
	"This task is no longer available. Refreshing the task list.":
		"Esta tarefa não está mais disponível. Atualizando a lista.",
	"This task is no longer available. Refreshing the task board.":
		"Esta tarefa não está mais disponível. Atualizando o quadro.",
	"Unfoldd could not confirm whether task creation completed. Refresh the list before trying again.":
		"Não foi possível confirmar a criação. Atualize a lista antes de tentar novamente.",
	"Unfoldd could not confirm the status change. Refreshing the task board before another attempt.":
		"Não foi possível confirmar a mudança. Atualizando o quadro antes de tentar novamente.",
	"Unfoldd could not confirm whether the update completed. Refresh the task before trying again.":
		"Não foi possível confirmar a atualização. Recarregue a tarefa antes de tentar novamente.",
	"Unfoldd could not confirm whether deletion completed. The task list is being refreshed before another attempt.":
		"Não foi possível confirmar a exclusão. Atualizando a lista antes de tentar novamente.",
	"This workspace has no tables yet.": "Este espaço ainda não tem planilhas.",
	"This table has no columns yet.": "Esta planilha ainda não tem colunas.",
	"This table has no rows yet.": "Esta planilha ainda não tem linhas.",
	"Loading columns…": "Carregando colunas…",
	"Loading rows…": "Carregando linhas…",
	"Unfoldd could not load these tables. Check workspace access or your connection, then try again.":
		"Não foi possível carregar as planilhas. Confira o acesso ao espaço e a conexão.",
	"Unfoldd could not load these columns. Check table access or your connection, then try again.":
		"Não foi possível carregar as colunas. Confira o acesso à planilha e a conexão.",
	"Unfoldd could not load these rows. Check table access or your connection, then try again.":
		"Não foi possível carregar as linhas. Confira o acesso à planilha e a conexão.",
	"Custom tables": "Planilhas personalizadas",
	"Create table": "Criar planilha",
	"Creating table…": "Criando planilha…",
	"Table name": "Nome da planilha",
	"Create column": "Criar coluna",
	"Add column": "Adicionar coluna",
	"Column name": "Nome da coluna",
	"Column type": "Tipo da coluna",
	"Table columns": "Colunas da planilha",
	"Create row": "Criar linha",
	"Add a row": "Adicionar linha",
	"Edit row": "Editar linha",
	"Save row": "Salvar linha",
	"Rows in the selected table": "Linhas da planilha selecionada",
	"Search text columns": "Buscar em colunas de texto",
	"Filter rows by text": "Filtrar linhas por texto",
	"No rows match these filters.": "Nenhuma linha corresponde a estes filtros.",
	"No plottable numeric values in the visible rows.":
		"Não há valores numéricos para exibir nas linhas visíveis.",
	"Import rows from CSV": "Importar linhas de CSV",
	"Import {count} rows": "Importar {count} linhas",
	"Import 1 row": "Importar 1 linha",
	"Export visible rows as CSV": "Exportar linhas visíveis como CSV",
	"Choose a CSV file": "Escolher arquivo CSV",
	"CSV import preview": "Prévia da importação CSV",
	Cancel: "Cancelar",
	Table: "Tabela",
	"Bar chart": "Gráfico de barras",
	"View rows as": "Exibir linhas como",
	"Choose a column": "Escolher uma coluna",
	"Choose a numeric column to display a chart.":
		"Escolha uma coluna numérica para exibir o gráfico.",
	"Numeric column": "Coluna numérica",
	"Row labels": "Rótulos das linhas",
	"Row order": "Ordem das linhas",
	"Filter by column": "Filtrar por coluna",
	"Apply filter": "Aplicar filtro",
	"Clear filter": "Limpar filtro",
	"Clear sorting": "Limpar ordenação",
	"Clear typed filter": "Limpar filtro por tipo",
	"Clear preview": "Limpar prévia",
	"Sort by": "Ordenar por",
	"Delete row": "Excluir linha",
	"Sorted by": "Ordenado por",
	Value: "Valor",
	"Match value": "Valor correspondente",
	True: "Verdadeiro",
	False: "Falso",
	"Choose true or false": "Escolha verdadeiro ou falso",
	Week: "Semana",
	Day: "Dia",
	Previous: "Anterior",
	Next: "Próximo",
	"Add event": "Adicionar evento",
	"Create event": "Criar evento",
	"Creating event…": "Criando evento…",
	"Cancel event": "Cancelar evento",
	"Event title": "Título do evento",
	"Event date": "Data do evento",
	"MM/DD/YYYY": "DD/MM/AAAA",
	"Open date picker": "Abrir seletor de data",
	"Date format: MM/DD/YYYY.": "Formato da data: DD/MM/AAAA.",
	"Choose on calendar": "Escolher no calendário",
	"Select date": "Selecionar data",
	"Calendar date markers": "Feriados e datas comemorativas",
	"Selected date": "Data selecionada",
	"No calendar items on this date.": "Nenhum item na agenda nesta data.",
	"National holiday": "Feriado nacional",
	"Federal holiday": "Feriado federal dos EUA",
	Observance: "Data comemorativa",
	Observed: "observado",
	Event: "Evento",
	"No tasks or events on this day.": "Nenhuma tarefa ou evento neste dia.",
	"Unfoldd could not confirm whether the event was created. Refreshing calendar data before another attempt.":
		"Não foi possível confirmar a criação do evento. Atualizando a agenda antes de tentar novamente.",
	"Unfoldd could not create the event. Try again later.":
		"Não foi possível criar o evento. Tente novamente mais tarde.",
	"Enter an event title from 1 to 100 characters and a valid date.":
		"Digite um título de evento de 1 a 100 caracteres e uma data válida.",
	"Insert numeric column reference": "Inserir referência de coluna numérica",
	"Input column": "Coluna de entrada",
	"Formula column": "Coluna de fórmula",
	"Formula expression": "Expressão da fórmula",
	"Edit formula": "Editar fórmula",
	"Clear formula": "Limpar fórmula",
	"Save formula": "Salvar fórmula",
	"Saving formula…": "Salvando fórmula…",
	"Formula saved.": "Fórmula salva.",
	"Formula cleared.": "Fórmula removida.",
	"Enter a formula expression.": "Digite uma expressão para a fórmula.",
	"Check the formula syntax and numeric input references, then try again.":
		"Confira a sintaxe e as referências numéricas da fórmula e tente novamente.",
	"Use numeric references, finite numbers, parentheses, and +, -, *, or /. The API validates the expression before saving.":
		"Use referências numéricas, números finitos, parênteses e +, -, * ou /. A API valida a expressão antes de salvar.",
	"Calendar days": "dias da agenda",
	"No tasks or events in this": "Nenhuma tarefa ou evento nesta",
	"No tasks or events this month.": "Nenhuma tarefa ou evento neste mês.",
	"Permanently delete": "Excluir permanentemente",
	"Delete permanently": "Excluir definitivamente",
	"This cannot be undone.": "Esta ação não pode ser desfeita.",
	"Import {count} rows into this table?":
		"Importar {count} linhas para esta planilha?",
	"Imported {count} rows.": "{count} linhas importadas.",
	Due: "Prazo",
	task: "tarefa",
	tasks: "tarefas",
	Project: "Projeto",
	"not plotted": "não exibido no gráfico",
	"read-only": "somente leitura",
	Text: "Texto",
	Number: "Número",
	Date: "Data",
	Boolean: "Booleano",
	Mon: "Seg",
	Tue: "Ter",
	Wed: "Qua",
	Thu: "Qui",
	Fri: "Sex",
	Sat: "Sáb",
	Sun: "Dom",
	ascending: "crescente",
	descending: "decrescente",
	"formula error": "erro de fórmula",
	"Deleting…": "Excluindo…",
	Yes: "Sim",
	No: "Não",
	"Malformed CSV.": "Arquivo CSV malformado.",
	"The CSV file is malformed.": "O arquivo CSV está malformado.",
	"CSV headers must be unique, match table columns, and include every writable column.":
		"Os cabeçalhos do CSV devem ser únicos, corresponder às colunas da planilha e incluir todas as colunas editáveis.",
	"CSV files must contain between 1 and 100 data rows.":
		"Os arquivos CSV devem conter de 1 a 100 linhas de dados.",
};

interface LocaleContextValue {
	locale: Locale;
	setLocale: (locale: Locale) => void;
	t: (englishText: string) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
	const [locale, setLocaleState] = useState<Locale>("pt-BR");

	useEffect(() => {
		try {
			const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
			if (saved === "pt-BR" || saved === "en") setLocaleState(saved);
		} catch {
			// Keep the default locale when browser storage is unavailable.
		}
	}, []);

	useEffect(() => {
		document.documentElement.lang = locale;
	}, [locale]);

	const setLocale = useCallback((nextLocale: Locale) => {
		setLocaleState(nextLocale);
		try {
			window.localStorage.setItem(LOCALE_STORAGE_KEY, nextLocale);
		} catch {
			// The selected locale remains active for the current page.
		}
	}, []);

	const value = useMemo(
		() => ({
			locale,
			setLocale,
			t: (englishText: string) =>
				locale === "pt-BR"
					? (portugueseCopy[englishText] ?? englishText)
					: englishText,
		}),
		[locale, setLocale],
	);

	return (
		<LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
	);
}

export function useLocale() {
	const context = useContext(LocaleContext);
	if (!context)
		throw new Error("useLocale must be used within LocaleProvider.");
	return context;
}
