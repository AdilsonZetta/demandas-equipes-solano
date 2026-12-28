/* Único lugar dos endereços externos do app Demandas Equipes Solano.
   approvalWebAppUrl: cole aqui o URL que termina em /exec depois de implantar o Apps Script
   (apps-script/Code.gs) como App da Web. Enquanto estiver vazio, o app mostra a tela de
   entrada, mas não lê nem grava a planilha.
   pushApiUrl / uploadApiUrl / vapidPublicKey: vazios por enquanto (avisos e anexos desligados). */
window.UJUMP_CONFIG = {
  approvalWebAppUrl: "",
  vapidPublicKey: "",
  pushApiUrl: "",
  aiApiUrl: "https://ijjhtfryawtjoxvprjix.supabase.co/functions/v1/demandas-ai",
  uploadApiUrl: "",
};
