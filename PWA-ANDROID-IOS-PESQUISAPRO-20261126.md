# PesquisaPro como app Android e iPhone — etapa PWA

## O que foi preparado nesta etapa

O `app.html` agora declara um manifesto PWA, metadados compatíveis com iOS, ícones Android/iPhone e um convite de instalação. O worker existente `push-sw.js` foi mantido como o único service worker do domínio, compartilhando a instalação PWA com as notificações Push. Ele guarda apenas a tela informativa offline e o ícone; não armazena o painel autenticado, respostas, perfis nem chamadas ao Supabase.

Esta versão **não oferece entrevistas offline**. Login, carregamento de pesquisas, gravações, geolocalização e envio de respostas continuam dependendo de conexão. A tela offline informa essa limitação para evitar a falsa impressão de que uma resposta foi sincronizada.

## Como instalar depois de publicar

- **Android:** abrir `https://www.pesquisa-pro.com/app.html` no Chrome e tocar em **Instalar**. Se o aviso não aparecer, abrir o menu do Chrome e escolher **Instalar app** ou **Adicionar à tela inicial**.
- **iPhone/iPad:** abrir o mesmo endereço no Safari, tocar em **Compartilhar** e escolher **Adicionar à Tela de Início**. O Safari não apresenta o mesmo prompt automático do Android; a PWA exibe uma instrução própria.

## Checklist de validação em aparelhos

1. Confirmar que o ícone é instalado com o nome PesquisaPro.
2. Fazer login/logout e testar senha recuperada.
3. Em uma coleta autorizada, verificar localização, microfone, gravação, upload de arquivo, abertura de WhatsApp, mapas e PDFs/Excel.
4. Confirmar que notificações Push existentes continuam funcionando após atualizar o worker.
5. Desconectar a internet e confirmar que só aparece o aviso offline — nenhuma resposta deve ser considerada salva.

## Próxima etapa: Google Play e App Store

Após validar a PWA em Android e iPhone, a etapa seguinte é criar um wrapper nativo com Capacitor, gerar projetos Android/iOS e testar as permissões nativas. Antes de enviar às lojas será necessário preparar contas de desenvolvedor, identificadores de pacote, ícones/telas de loja, assinatura dos builds, política de privacidade e credenciais de Push Android/iOS. A compatibilidade de geolocalização, microfone, uploads/downloads, PDFs e navegação externa precisa ser verificada nos WebViews nativos. **Nenhum projeto nativo foi criado ou enviado às lojas nesta etapa.**

## Estado da publicação

Esta implementação está preparada na branch `mobile/pwa-20261126`. A alteração não foi publicada; a implantação em produção deve ocorrer depois da autorização expressa do responsável e de uma validação final do commit.
