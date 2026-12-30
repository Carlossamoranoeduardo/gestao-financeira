# Clientes instaláveis — candidato de entrega 4
Os três projetos são shells com WebView do respectivo sistema operacional e a aplicação HTTPS centralizada. O núcleo continua no servidor; não guardam segredos Asaas. Não funcionam sem o servidor. A implementação do cliente iOS não equivale a um IPA assinado e o aplicativo Android debug não é para distribuição comercial.
A origem HTTPS é definida em build e não pode ser trocada pelo usuário dentro do app. Links Asaas abre no navegador externo; certificado inválido não é aceito. O portal implementa exportação CSV e impressão para os clientes.
## Android
SDK Android 35, JDK 17, Gradle 8.11.1. Na pasta native/android: gradle assembleDebug -PportalUrl=https://DOMINIO
APK em app/build/outputs/apk/debug/app-debug.apk. Para produção, gerar assinatura própria e AAB/APK release conforme política atual da Play Store. Testar em dispositivo e assinar com conta do cliente.
## Windows
Windows com SDK .NET 8 e Edge WebView2 Runtime. Na pasta native/windows:
dotnet publish -c Release -r win-x64 --self-contained true -p:PortalUrl=https://DOMINIO -o build
O EXE e DLLs da pasta build devem ser distribuídos juntos. Assinatura Authenticode e instalador MSIX estão pendentes.
## iOS
Mac com Xcode e XcodeGen. Na pasta native/ios:
xcodegen generate
xcodebuild -project GestaoFinanceira.xcodeproj -scheme GestaoFinanceira -configuration Release -sdk iphonesimulator CODE_SIGNING_ALLOWED=NO PORTAL_URL=https://DOMINIO build
Para dispositivo e IPA, utilize Apple Developer do cliente, bundle ID autorizado, provisioning, assinatura e archive/export apropriados. TestFlight/App Store dependem da aprovação da Apple.
## GitHub Actions
O workflow manual "Compilar aplicativos (candidato a entrega)" gera Windows, APK debug e app de simulador iOS; não publica nada. Rode com o domínio correto. Esta infraestrutura não foi executada neste ambiente; requer repo do usuário e runners do GitHub. IDs de aplicativos e assinaturas devem ser aprovados pelo cliente. Testar emissão/pagamento somente com conta aprovada, sem permitir emissão involuntária.
