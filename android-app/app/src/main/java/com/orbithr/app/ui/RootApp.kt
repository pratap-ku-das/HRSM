package com.orbithr.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.navigation.NavType
import androidx.navigation.compose.*
import androidx.navigation.navArgument
import com.orbithr.app.SessionState
import com.orbithr.app.core.model.AttendanceVerificationResult
import com.orbithr.app.core.model.AdminRegisterData
import com.orbithr.app.core.model.CompanyRegisterData
import com.orbithr.app.core.model.MeDto
import com.orbithr.app.core.model.AndroidReleaseDto
import com.orbithr.app.core.model.RegisterCompanyRequest

import com.orbithr.app.UpdateState

@Composable
fun RootApp(
    state: SessionState,
    error: String?,
    login: (String, String, String?) -> Unit,
    registerCompany: (RegisterCompanyRequest, (String?) -> Unit) -> Unit,
    logout: () -> Unit,
    verifyAttendance: (String, (AttendanceVerificationResult) -> Unit) -> Unit,
    availableUpdate: AndroidReleaseDto?,
    dismissUpdate: () -> Unit,
    recoveryMessage:String?,
    forgotPassword:(String)->Unit,
    activateAccount:(String,String)->Unit,
    resetPassword:(String,String)->Unit,
    clearRecoveryMessage:()->Unit,
    notificationRoute:String? = null,
    notificationRouteConsumed:()->Unit = {},
    updateState: UpdateState = UpdateState.Idle,
    onDownloadUpdate: (AndroidReleaseDto) -> Unit = {},
    onInstallUpdate: (java.io.File) -> Unit = {},
    onCancelUpdate: () -> Unit = {},
) {
    when (state) {
        SessionState.Loading -> OrbitSplash()
        SessionState.SignedOut -> LoginScreen(error, login, registerCompany, recoveryMessage, forgotPassword, activateAccount, resetPassword, clearRecoveryMessage)
        is SessionState.SignedIn -> SignedInApp(state.me, logout, verifyAttendance, notificationRoute, notificationRouteConsumed)
    }

    val activeRelease = (updateState as? UpdateState.Available)?.release
        ?: (updateState as? UpdateState.Downloading)?.release
        ?: (updateState as? UpdateState.ReadyToInstall)?.release
        ?: (updateState as? UpdateState.Error)?.release
        ?: availableUpdate

    activeRelease?.let { release ->
        UpdateAvailableDialog(
            release = release,
            updateState = updateState,
            dismiss = dismissUpdate,
            onDownload = { onDownloadUpdate(release) },
            onInstall = { (updateState as? UpdateState.ReadyToInstall)?.apkFile?.let(onInstallUpdate) },
            onCancel = onCancelUpdate,
        )
    }
}

@Composable
private fun UpdateAvailableDialog(
    release: AndroidReleaseDto,
    updateState: UpdateState,
    dismiss: () -> Unit,
    onDownload: () -> Unit,
    onInstall: () -> Unit,
    onCancel: () -> Unit,
) {
    val uriHandler = LocalUriHandler.current
    AlertDialog(
        onDismissRequest = {
            if (updateState is UpdateState.Downloading) {
                onCancel()
            }
            dismiss()
        },
        icon = { Icon(Icons.Outlined.SystemUpdate, null, tint = OrbitViolet) },
        title = { Text("OrbitHR ${release.versionName} is available") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(release.releaseNotes, color = OrbitInk)
                when (updateState) {
                    is UpdateState.Downloading -> {
                        if (updateState.progress >= 0) {
                            val pct = (updateState.progress * 100).toInt()
                            Text("Downloading package... ($pct%)", style = MaterialTheme.typography.bodySmall, color = OrbitViolet)
                            LinearProgressIndicator(
                                progress = { updateState.progress },
                                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp)),
                            )
                        } else {
                            Text("Downloading package...", style = MaterialTheme.typography.bodySmall, color = OrbitViolet)
                            LinearProgressIndicator(
                                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp)),
                            )
                        }
                    }
                    is UpdateState.ReadyToInstall -> {
                        Text("Download complete and verified. Ready to install.", style = MaterialTheme.typography.bodySmall, color = OrbitMint)
                    }
                    is UpdateState.Error -> {
                        Text("Download failed: ${updateState.message}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                    }
                    else -> {
                        Text("Update now downloads and installs the verified OrbitHR APK.", style = MaterialTheme.typography.bodySmall, color = OrbitMuted)
                    }
                }
            }
        },
        confirmButton = {
            when (updateState) {
                is UpdateState.Downloading -> {
                    Button(onClick = onCancel) {
                        Text("Cancel")
                    }
                }
                is UpdateState.ReadyToInstall -> {
                    Button(onClick = onInstall) {
                        Icon(Icons.Outlined.SystemUpdate, null)
                        Spacer(Modifier.width(7.dp))
                        Text("Install now")
                    }
                }
                is UpdateState.Error -> {
                    Button(onClick = onDownload) {
                        Icon(Icons.Outlined.Refresh, null)
                        Spacer(Modifier.width(7.dp))
                        Text("Retry download")
                    }
                }
                else -> {
                    Button(onClick = onDownload) {
                        Icon(Icons.Outlined.Download, null)
                        Spacer(Modifier.width(7.dp))
                        Text("Download & Install")
                    }
                }
            }
        },
        dismissButton = {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                if (updateState !is UpdateState.Downloading) {
                    TextButton(onClick = { uriHandler.openUri(release.downloadUrl) }) {
                        Text("Browser link", style = MaterialTheme.typography.bodySmall)
                    }
                    TextButton(onClick = dismiss) {
                        Text("Later")
                    }
                }
            }
        },
        shape = RoundedCornerShape(28.dp),
    )
}

@Composable
private fun OrbitSplash() {
    Box(Modifier.fillMaxSize().background(OrbitHeroBrush), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(22.dp)) {
            OrbitLogo(light = true)
            CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(28.dp))
            Text("Preparing your workspace", color = Color.White.copy(alpha = .72f), style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun LoginScreen(error: String?, login: (String, String, String?) -> Unit, registerCompany: (RegisterCompanyRequest, (String?) -> Unit) -> Unit, recoveryMessage:String?,forgotPassword:(String)->Unit,activateAccount:(String,String)->Unit,resetPassword:(String,String)->Unit,clearRecoveryMessage:()->Unit) {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var mfaCode by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var recoveryMode by remember{mutableStateOf<String?>(null)}
    var showRegisterDialog by remember { mutableStateOf(false) }
    OrbitBackground {
        Column(
            Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 22.dp, vertical = 20.dp),
        ) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(32.dp),
                color = Color.Transparent,
            ) {
                Box(Modifier.background(OrbitHeroBrush).padding(24.dp)) {
                    Column(verticalArrangement = Arrangement.spacedBy(22.dp)) {
                        OrbitLogo(light = true)
                        Spacer(Modifier.height(20.dp))
                        Surface(shape = RoundedCornerShape(50), color = Color.White.copy(alpha = .12f)) {
                            Row(Modifier.padding(horizontal = 12.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                                Icon(Icons.Outlined.AutoAwesome, null, tint = OrbitCyan, modifier = Modifier.size(16.dp))
                                Text("Your workday, beautifully connected", color = Color.White, style = MaterialTheme.typography.labelMedium)
                            }
                        }
                        Text("Welcome back\nto better work.", style = MaterialTheme.typography.displaySmall, color = Color.White)
                        Text("Attendance, leave, pay and your entire employee experience—in one secure space.", color = Color.White.copy(alpha = .72f), style = MaterialTheme.typography.bodyMedium)
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            LoginTrustChip(Icons.Outlined.VerifiedUser, "Face secure")
                            LoginTrustChip(Icons.Outlined.LocationOn, "Location ready")
                        }
                    }
                }
            }

            Column(Modifier.padding(horizontal = 4.dp, vertical = 26.dp), verticalArrangement = Arrangement.spacedBy(15.dp)) {
                Text("Sign in", style = MaterialTheme.typography.headlineMedium, color = OrbitInk)
                Text("Use your registered work account", style = MaterialTheme.typography.bodyMedium, color = OrbitMuted)
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it.trim() },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Work email") },
                    placeholder = { Text("you@company.com") },
                    leadingIcon = { Icon(Icons.Outlined.AlternateEmail, null, tint = OrbitViolet) },
                    singleLine = true,
                    shape = RoundedCornerShape(18.dp),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
                )
                OutlinedTextField(value=mfaCode,onValueChange={mfaCode=it.filter(Char::isDigit).take(6)},modifier=Modifier.fillMaxWidth(),label={Text("Authenticator code (if enabled)")},leadingIcon={Icon(Icons.Outlined.Pin,null,tint=OrbitViolet)},singleLine=true,shape=RoundedCornerShape(18.dp),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Number,imeAction=ImeAction.Done))
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Password") },
                    leadingIcon = { Icon(Icons.Outlined.Lock, null, tint = OrbitViolet) },
                    trailingIcon = {
                        IconButton(onClick = { passwordVisible = !passwordVisible }) {
                            Icon(if (passwordVisible) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility, if (passwordVisible) "Hide password" else "Show password")
                        }
                    },
                    visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                    singleLine = true,
                    shape = RoundedCornerShape(18.dp),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                )
                error?.let {
                    Surface(shape = RoundedCornerShape(16.dp), color = OrbitRose.copy(alpha = .09f)) {
                        Row(Modifier.fillMaxWidth().padding(13.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.ErrorOutline, null, tint = OrbitRose, modifier = Modifier.size(19.dp))
                            Text(it, color = Color(0xFFB93259), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                Button(
                    onClick = { login(email.lowercase(), password, mfaCode.takeIf(String::isNotBlank)) },
                    modifier = Modifier.fillMaxWidth().height(56.dp),
                    enabled = email.contains('@') && password.length >= 8,
                    shape = RoundedCornerShape(18.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = OrbitViolet),
                ) {
                    Text("Enter your workspace")
                    Spacer(Modifier.width(10.dp))
                    Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, modifier = Modifier.size(18.dp))
                }
                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
                    TextButton(onClick={recoveryMode="FORGOT"}){Text("Forgot password?")}
                    TextButton(onClick={recoveryMode="ACTIVATE"}){Text("Activate account")}
                }
                OutlinedButton(
                    onClick = { showRegisterDialog = true },
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                    shape = RoundedCornerShape(18.dp),
                ) {
                    Icon(Icons.Outlined.Business, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Register New Company Workspace")
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.Lock, null, tint = OrbitMint, modifier = Modifier.size(14.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Encrypted connection · OrbitHR Secure", style = MaterialTheme.typography.bodySmall, color = OrbitMuted)
                }
            }
        }
    }
    recoveryMode?.let{mode->RecoveryDialog(mode,recoveryMessage,{recoveryMode=null;clearRecoveryMessage()},forgotPassword,activateAccount,resetPassword)}
    if (showRegisterDialog) {
        RegisterCompanyDialog(
            dismiss = { showRegisterDialog = false },
            submit = registerCompany,
        )
    }
}

@Composable
private fun RegisterCompanyDialog(
    dismiss: () -> Unit,
    submit: (RegisterCompanyRequest, (String?) -> Unit) -> Unit,
) {
    var step by remember { mutableIntStateOf(0) }
    var companyName by remember { mutableStateOf("") }
    var companyEmail by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var address by remember { mutableStateOf("") }
    var adminName by remember { mutableStateOf("") }
    var adminEmail by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }
    var yearly by remember { mutableStateOf(true) }
    var tier by remember { mutableStateOf("STARTER") }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<String?>(null) }

    val planCode = if (yearly) "${tier}_YEARLY" else tier

    AlertDialog(
        onDismissRequest = { if (!busy) dismiss() },
        shape = RoundedCornerShape(28.dp),
        title = {
            Column {
                Text("Create Company Workspace")
                Text("Step ${step + 1} of 3 · 14-Day Free Trial", style = MaterialTheme.typography.labelSmall, color = OrbitMuted)
            }
        },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                when (step) {
                    0 -> {
                        OutlinedTextField(companyName, { companyName = it }, Modifier.fillMaxWidth(), label = { Text("Company name *") }, singleLine = true)
                        OutlinedTextField(companyEmail, { companyEmail = it.trim() }, Modifier.fillMaxWidth(), label = { Text("Official company email *") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
                        OutlinedTextField(phone, { phone = it }, Modifier.fillMaxWidth(), label = { Text("Phone number") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone))
                        OutlinedTextField(address, { address = it }, Modifier.fillMaxWidth(), label = { Text("Headquarters address") })
                    }
                    1 -> {
                        OutlinedTextField(adminName, { adminName = it }, Modifier.fillMaxWidth(), label = { Text("Admin full name *") }, singleLine = true)
                        OutlinedTextField(adminEmail, { adminEmail = it.trim() }, Modifier.fillMaxWidth(), label = { Text("Admin login email *") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
                        OutlinedTextField(password, { password = it }, Modifier.fillMaxWidth(), label = { Text("Password (min 10 chars) *") }, visualTransformation = PasswordVisualTransformation(), singleLine = true)
                        OutlinedTextField(confirmPassword, { confirmPassword = it }, Modifier.fillMaxWidth(), label = { Text("Confirm password *") }, visualTransformation = PasswordVisualTransformation(), singleLine = true)
                    }
                    else -> {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(selected = !yearly, onClick = { yearly = false }, label = { Text("Monthly") })
                            FilterChip(selected = yearly, onClick = { yearly = true }, label = { Text("Yearly (20% OFF)") })
                        }
                        listOf(
                            Triple("STARTER", "Starter · Up to 25 staff", if (yearly) "₹3,199/yr" else "₹299/mo"),
                            Triple("GROWTH", "Growth · Up to 100 staff", if (yearly) "₹7,999/yr" else "₹799/mo"),
                            Triple("BUSINESS", "Business · Unlimited staff", if (yearly) "₹11,999/yr" else "₹1,199/mo"),
                        ).forEach { (code, label, price) ->
                            FilterChip(
                                selected = tier == code,
                                onClick = { tier = code },
                                label = { Text("$label — $price") },
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        Text("Includes pre-seeded departments, designations, salary template, leave policies (Annual, Sick, Casual) & 14-day free trial.", style = MaterialTheme.typography.bodySmall, color = OrbitMuted)
                    }
                }
                err?.let { Text(it, color = OrbitRose, style = MaterialTheme.typography.bodySmall) }
            }
        },
        confirmButton = {
            Button(
                enabled = !busy,
                onClick = {
                    err = null
                    when (step) {
                        0 -> {
                            if (companyName.trim().length < 2) { err = "Enter company name (min 2 chars)."; return@Button }
                            if (!companyEmail.contains('@')) { err = "Enter a valid company email."; return@Button }
                            step = 1
                        }
                        1 -> {
                            if (adminName.trim().length < 2) { err = "Enter admin full name."; return@Button }
                            if (!adminEmail.contains('@')) { err = "Enter a valid admin email."; return@Button }
                            if (password.length < 10) { err = "Password must be at least 10 characters."; return@Button }
                            if (password != confirmPassword) { err = "Passwords do not match."; return@Button }
                            step = 2
                        }
                        else -> {
                            busy = true
                            submit(
                                RegisterCompanyRequest(
                                    companyData = CompanyRegisterData(
                                        name = companyName.trim(),
                                        email = companyEmail.trim(),
                                        phone = phone.trim().ifBlank { null },
                                        address = address.trim().ifBlank { null },
                                    ),
                                    adminData = AdminRegisterData(
                                        fullName = adminName.trim(),
                                        email = adminEmail.trim(),
                                        password = password,
                                    ),
                                    plan = planCode,
                                    paymentMode = "TRIAL_AUTOPAY",
                                ),
                            ) { failure ->
                                busy = false
                                if (failure != null) err = failure else dismiss()
                            }
                        }
                    }
                },
            ) {
                Text(if (busy) "Provisioning..." else if (step < 2) "Next" else "Launch Workspace")
            }
        },
        dismissButton = {
            TextButton(enabled = !busy, onClick = { err = null; if (step > 0) step-- else dismiss() }) {
                Text(if (step > 0) "Back" else "Cancel")
            }
        },
    )
}

@Composable
private fun RecoveryDialog(mode:String,message:String?,dismiss:()->Unit,forgot:(String)->Unit,activate:(String,String)->Unit,reset:(String,String)->Unit){
    var email by remember{mutableStateOf("")};var token by remember{mutableStateOf("")};var password by remember{mutableStateOf("")};var resetMode by remember{mutableStateOf(false)}
    val forgotMode=mode=="FORGOT"&&!resetMode
    AlertDialog(onDismissRequest=dismiss,title={Text(if(forgotMode)"Reset password" else if(mode=="ACTIVATE")"Activate account" else "Set new password")},text={Column(verticalArrangement=Arrangement.spacedBy(9.dp)){
        if(forgotMode)OutlinedTextField(email,{email=it.trim()},Modifier.fillMaxWidth(),label={Text("Work email")},singleLine=true)
        else{OutlinedTextField(token,{token=it.trim()},Modifier.fillMaxWidth(),label={Text("Secure token from email")});OutlinedTextField(password,{password=it},Modifier.fillMaxWidth(),label={Text("New password")},visualTransformation=PasswordVisualTransformation())}
        message?.let{Text(it,color=if(it.contains("completed")||it.contains("queued")||it.contains("activated"))OrbitMint else OrbitRose,style=MaterialTheme.typography.bodySmall)}
        if(forgotMode)TextButton(onClick={resetMode=true}){Text("I already have a reset token")}
    }},confirmButton={Button(onClick={if(forgotMode)forgot(email) else if(mode=="ACTIVATE")activate(token,password) else reset(token,password)},enabled=if(forgotMode)email.contains('@') else token.length>=16&&password.length>=8){Text(if(forgotMode)"Send reset email" else "Confirm")}},dismissButton={TextButton(onClick=dismiss){Text("Cancel")}})
}

@Composable
private fun RowScope.LoginTrustChip(icon: ImageVector, label: String) {
    Surface(modifier = Modifier.weight(1f), shape = RoundedCornerShape(15.dp), color = Color.White.copy(alpha = .1f)) {
        Row(Modifier.padding(11.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            Icon(icon, null, tint = OrbitCyan, modifier = Modifier.size(17.dp))
            Text(label, color = Color.White, style = MaterialTheme.typography.labelMedium)
        }
    }
}

private data class Destination(val route: String, val label: String, val icon: ImageVector, val activeIcon: ImageVector)

@Composable
private fun SignedInApp(me: MeDto, logout: () -> Unit, verifyAttendance: (String, (AttendanceVerificationResult) -> Unit) -> Unit, notificationRoute: String?, notificationRouteConsumed: () -> Unit) {
    val nav = rememberNavController()
    LaunchedEffect(notificationRoute) {
        if (notificationRoute.isNullOrBlank()) return@LaunchedEffect
        val destination = when {
            notificationRoute.startsWith("/attendance") -> "attendance"
            notificationRoute.startsWith("/leave") -> "leave"
            notificationRoute.startsWith("/self-service") && notificationRoute.contains("pay") -> "pay"
            notificationRoute.startsWith("/pay") -> "pay"
            notificationRoute.startsWith("/expenses") -> "expenses"
            notificationRoute.startsWith("/approvals") -> "approvals"
            notificationRoute.startsWith("/profile") -> "profile"
            notificationRoute.startsWith("/workspace") || notificationRoute.startsWith("/documents") -> "workspace"
            else -> "notifications"
        }
        nav.navigate(destination) { launchSingleTop = true }
        notificationRouteConsumed()
    }
    val destinations = listOf(
        Destination("home", "Home", Icons.Outlined.Home, Icons.Outlined.Home),
        Destination("attendance", "Time", Icons.Outlined.Schedule, Icons.Outlined.Timer),
        Destination("leave", "Leave", Icons.Outlined.EventAvailable, Icons.Outlined.EventAvailable),
        Destination("pay", "Pay", Icons.Outlined.AccountBalanceWallet, Icons.Outlined.AccountBalanceWallet),
        Destination("more", "More", Icons.Outlined.GridView, Icons.Outlined.GridView),
    )
    Scaffold(
        containerColor = Color.Transparent,
        bottomBar = {
            val entry by nav.currentBackStackEntryAsState()
            val current = entry?.destination?.route
            Surface(
                modifier = Modifier.navigationBarsPadding().padding(horizontal = 14.dp, vertical = 10.dp).fillMaxWidth(),
                shape = RoundedCornerShape(26.dp),
                color = Color(0xFF171932),
                shadowElevation = 16.dp,
            ) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 7.dp, vertical = 7.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                    destinations.forEach { item ->
                        val selected = current == item.route
                        Column(
                            modifier = Modifier
                                .clip(RoundedCornerShape(18.dp))
                                .clickable {
                                    nav.navigate(item.route) {
                                        popUpTo("home") { saveState = true }
                                        launchSingleTop = true
                                        restoreState = true
                                    }
                                }
                                .padding(horizontal = 13.dp, vertical = 8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            Box(
                                Modifier
                                    .size(width = 34.dp, height = 25.dp)
                                    .background(if (selected) Brush.horizontalGradient(listOf(OrbitViolet, OrbitCyan)) else Brush.linearGradient(listOf(Color.Transparent, Color.Transparent)), RoundedCornerShape(50)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(if (selected) item.activeIcon else item.icon, item.label, tint = if (selected) Color.White else Color(0xFF9CA1BD), modifier = Modifier.size(18.dp))
                            }
                            Text(item.label, style = MaterialTheme.typography.labelMedium, color = if (selected) Color.White else Color(0xFF9CA1BD), textAlign = TextAlign.Center)
                        }
                    }
                }
            }
        },
    ) { padding ->
        OrbitBackground {
            NavHost(nav, "home", Modifier.padding(padding)) {
                composable("home") {
                    HomeScreen(
                        me,
                        attendance = { nav.navigate("attendance") },
                        leave = { nav.navigate("leave") },
                        pay = { nav.navigate("pay") },
                        people = { nav.navigate("employees") },
                        approvals = { nav.navigate("approvals") },
                    )
                }
                composable("attendance") { AttendanceScreen(verifyAttendance, hasEmployeeProfile = me.employee != null) }
                composable("leave") { LeaveScreen(hasEmployeeProfile = me.employee != null) }
                composable("pay") {
                    PayslipScreen(
                        hasEmployeeProfile = me.employee != null,
                        onViewPdf = { title, type, id ->
                            val encodedTitle = java.net.URLEncoder.encode(title, "UTF-8")
                            nav.navigate("pdf-viewer/$type/$id?title=$encodedTitle")
                        }
                    )
                }
                composable("more") { MoreScreen(me, logout, { nav.navigate("expenses") }, { nav.navigate("employees") }, { nav.navigate("attendanceRequests") }, { nav.navigate("approvals") }, { nav.navigate("notifications") }, { nav.navigate("workspace") }, { nav.navigate("payrollAdmin") }, { nav.navigate("profile") }, { nav.navigate("company") }, { nav.navigate("security") }, { nav.navigate("operations") }, { nav.navigate("settings") }, { nav.navigate("my-assets") }, { nav.navigate("billing") }, { nav.navigate("roles") }) }
                composable("expenses") { ExpenseScreen(back = { nav.popBackStack() }, hasEmployeeProfile = me.employee != null) }
                composable("employees") { EmployeeScreen(back = { nav.popBackStack() }, canManage = "employee.manage" in me.user.permissions) }
                composable("attendanceRequests") { AttendanceRequestsScreen(back = { nav.popBackStack() }, hasEmployeeProfile = me.employee != null) }
                composable("billing") { SubscriptionScreen(me, back = { nav.popBackStack() }) }
                composable("roles") { UserRolesScreen(me, back = { nav.popBackStack() }) }
                composable("approvals") { ApprovalInboxScreen(back = { nav.popBackStack() }) }
                composable("notifications") { NotificationCenterScreen(back = { nav.popBackStack() }) }
                composable("workspace") { EmployeeHubScreen(back = { nav.popBackStack() }) }
                composable("payrollAdmin") { PayrollAdminScreen(back = { nav.popBackStack() }) }
                composable("profile") { NativeProfileScreen(me, back = { nav.popBackStack() }) }
                composable("company") { NativeCompanyScreen(me, back = { nav.popBackStack() }) }
                composable("security") { NativeSecurityScreen(back = { nav.popBackStack() }, signedOut = logout) }
                composable("operations") { NativeOperationsScreen(back = { nav.popBackStack() }) }
                composable("settings") { NativeSettingsScreen(back = { nav.popBackStack() }) }
                composable("my-assets") { MyAssetsScreen(onBack = { nav.popBackStack() }) }
                composable(
                    route = "pdf-viewer/{type}/{id}?title={title}",
                    arguments = listOf(
                        navArgument("type") { type = NavType.StringType },
                        navArgument("id") { type = NavType.StringType },
                        navArgument("title") {
                            type = NavType.StringType
                            defaultValue = "Document"
                        }
                    )
                ) { backStackEntry ->
                    val type = backStackEntry.arguments?.getString("type").orEmpty()
                    val id = backStackEntry.arguments?.getString("id").orEmpty()
                    val rawTitle = backStackEntry.arguments?.getString("title").orEmpty()
                    val title = runCatching { java.net.URLDecoder.decode(rawTitle, "UTF-8") }.getOrDefault(rawTitle)
                    PdfViewerScreen(
                        title = title,
                        type = type,
                        documentId = id,
                        onBack = { nav.popBackStack() }
                    )
                }
            }
        }
    }
}
