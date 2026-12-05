package com.orbithr.app.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForwardIos
import androidx.compose.material.icons.automirrored.outlined.EventNote
import androidx.compose.material.icons.automirrored.outlined.Login
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import com.orbithr.app.core.model.*
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import kotlinx.coroutines.delay

private val attendanceTimeFormat = DateTimeFormatter.ofPattern("hh:mm a", Locale.ENGLISH)

private fun String?.asLocalAttendanceTime(): String {
    if (this.isNullOrBlank()) return "--:--"
    return runCatching { Instant.parse(this).atZone(ZoneId.systemDefault()).format(attendanceTimeFormat) }
        .getOrElse { substringAfter('T').take(5) }
}

private fun String.prettyDate(): String = runCatching {
    LocalDate.parse(substringBefore('T')).format(DateTimeFormatter.ofPattern("dd MMM yyyy", Locale.ENGLISH))
}.getOrDefault(substringBefore('T'))

private fun Double.money(): String = java.text.NumberFormat.getCurrencyInstance(Locale("en", "IN")).format(this)

private fun AttendanceDto.workedTime(): String {
    if (clockInTime.isNullOrBlank()) return "No punch"
    return runCatching {
        val start = Instant.parse(clockInTime)
        val end = clockOutTime?.let(Instant::parse) ?: Instant.now()
        val totalMinutes = java.time.Duration.between(start, end).toMinutes().coerceAtLeast(0)
        "${totalMinutes / 60}h ${totalMinutes % 60}m${if (clockOutTime == null) " live" else ""}"
    }.getOrDefault("Recorded")
}

@Composable
fun OrbitListItem(
    headline: @Composable () -> Unit,
    supporting: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    enabled: Boolean = true,
    onClick: (() -> Unit)? = null,
) {
    Surface(
        modifier = modifier.fillMaxWidth().then(if (onClick != null && enabled) Modifier.clickable(onClick = onClick) else Modifier),
        shape = RoundedCornerShape(20.dp),
        color = if (enabled) Color.White else Color(0xFFF1F2F7),
        border = BorderStroke(1.dp, if (enabled) Color(0xFFE9EAF2) else Color(0xFFE4E5EB)),
    ) {
        ListItem(
            headlineContent = headline,
            supportingContent = supporting,
            leadingContent = leading,
            trailingContent = trailing,
            colors = ListItemDefaults.colors(
                containerColor = Color.Transparent,
                headlineColor = OrbitInk.copy(alpha = if (enabled) 1f else .45f),
                supportingColor = OrbitMuted.copy(alpha = if (enabled) 1f else .5f),
            ),
        )
    }
}

@Composable
fun Page(
    eyebrow: String,
    title: String,
    subtitle: String? = null,
    action: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(Modifier.fillMaxSize().statusBarsPadding().padding(horizontal = 18.dp)) {
        OrbitPageHeader(eyebrow, title, subtitle, action)
        content()
    }
}

@Composable
fun <T> StateBody(state: LoadState<T>, retry: () -> Unit, body: @Composable (T) -> Unit) {
    when {
        state.loading && state.data == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                CircularProgressIndicator(color = OrbitViolet, strokeWidth = 3.dp, modifier = Modifier.size(34.dp))
                Text("Syncing your workspace", style = MaterialTheme.typography.bodySmall, color = OrbitMuted)
            }
        }
        state.error != null && state.data == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            val uriHandler = LocalUriHandler.current
            val isSubscriptionError = state.error.contains("subscription", ignoreCase = true) ||
                state.error.contains("trial", ignoreCase = true) ||
                state.error.contains("plan", ignoreCase = true)
            OrbitGlassCard(Modifier.fillMaxWidth()) {
                Icon(Icons.Outlined.CloudOff, null, tint = OrbitRose, modifier = Modifier.size(30.dp))
                Spacer(Modifier.height(10.dp))
                Text(if (isSubscriptionError) "Subscription attention required" else "We couldn't sync this page", style = MaterialTheme.typography.titleLarge)
                Text(state.error, color = OrbitMuted, style = MaterialTheme.typography.bodySmall)
                Spacer(Modifier.height(14.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = retry, shape = RoundedCornerShape(14.dp)) { Icon(Icons.Outlined.Refresh, null); Spacer(Modifier.width(7.dp)); Text("Try again") }
                    if (isSubscriptionError) {
                        OutlinedButton(onClick = { uriHandler.openUri("https://hr.balajione.dev") }, shape = RoundedCornerShape(14.dp)) {
                            Text("Open Billing")
                        }
                    }
                }
            }
        }
        state.data != null -> body(state.data)
    }
}

@Composable
private fun MetricCard(label: String, value: String, icon: ImageVector, color: Color, modifier: Modifier = Modifier) {
    Surface(modifier, shape = RoundedCornerShape(22.dp), color = Color.White, border = BorderStroke(1.dp, Color(0xFFE9EAF3)), shadowElevation = 2.dp) {
        Column(Modifier.padding(15.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.size(34.dp).background(color.copy(alpha = .11f), RoundedCornerShape(11.dp)), contentAlignment = Alignment.Center) {
                Icon(icon, null, tint = color, modifier = Modifier.size(18.dp))
            }
            Text(value, style = MaterialTheme.typography.headlineSmall, color = OrbitInk)
            Text(label, style = MaterialTheme.typography.bodySmall, color = OrbitMuted, maxLines = 1)
        }
    }
}

@Composable
fun HomeScreen(
    me: MeDto,
    attendance: () -> Unit,
    leave: () -> Unit,
    pay: () -> Unit,
    people: () -> Unit,
    approvals: () -> Unit,
    vm: HomeViewModel = hiltViewModel(),
) {
    val state by vm.state.collectAsState()
    val firstName = me.user.fullName.substringBefore(' ')
    val workspaceKind = me.user.mobileWorkspaceKind()
    Page(me.user.mobileWorkspaceTitle(), "Good ${greeting()}, $firstName", me.employee?.designation?.title ?: me.company.name, action = {
        Surface(shape = CircleShape, color = OrbitViolet, shadowElevation = 6.dp) {
            Box(Modifier.size(46.dp), contentAlignment = Alignment.Center) {
                Text(me.user.fullName.split(' ').mapNotNull { it.firstOrNull()?.uppercase() }.take(2).joinToString(""), color = Color.White, fontWeight = FontWeight.Bold)
            }
        }
    }) {
        StateBody(state, vm::refresh) { dashboard ->
            LazyColumn(verticalArrangement = Arrangement.spacedBy(15.dp), contentPadding = PaddingValues(bottom = 20.dp)) {
                item {
                    Surface(shape = RoundedCornerShape(28.dp), color = Color.Transparent, modifier = Modifier.fillMaxWidth().shadow(14.dp, RoundedCornerShape(28.dp), spotColor = Color(0x443E36C8))) {
                        Box(Modifier.background(OrbitHeroBrush).padding(22.dp)) {
                            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                    Surface(shape = RoundedCornerShape(50), color = Color.White.copy(alpha = .13f)) {
                                        Row(Modifier.padding(horizontal = 11.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Box(Modifier.size(7.dp).background(OrbitMint, CircleShape))
                                            Text("Workspace live", color = Color.White, style = MaterialTheme.typography.labelMedium)
                                        }
                                    }
                                    Spacer(Modifier.weight(1f))
                                    OrbitLogo(compact = true, light = true)
                                }
                                Text(
                                    when (workspaceKind) {
                                        MobileWorkspaceKind.EMPLOYEE -> "Everything you need\nfor a brilliant workday."
                                        MobileWorkspaceKind.MANAGER -> "Your work and team,\ntogether in one place."
                                        MobileWorkspaceKind.HR_ADMIN -> "Run your workforce\nwith clarity and control."
                                        MobileWorkspaceKind.SUPER_ADMIN -> "Your organization,\nsecure and in control."
                                    },
                                    style = MaterialTheme.typography.headlineMedium,
                                    color = Color.White,
                                )
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Outlined.CalendarToday, null, tint = OrbitCyan, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(7.dp))
                                    Text(LocalDate.now().format(DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL)), color = Color.White.copy(alpha = .72f), style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                    }
                }
                if (me.user.canSeeWorkforcePulse()) {
                    item {
                        OrbitSectionTitle("Today at a glance", "Live workforce pulse", trailing = { IconButton(onClick = vm::refresh) { Icon(Icons.Outlined.Refresh, "Refresh", tint = OrbitViolet) } })
                    }
                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(11.dp)) {
                            MetricCard("Present today", dashboard.presentToday.toString(), Icons.Outlined.HowToReg, OrbitMint, Modifier.weight(1f))
                            MetricCard("Active people", dashboard.activeEmployees.toString(), Icons.Outlined.Groups, OrbitCyan, Modifier.weight(1f))
                            MetricCard("Leave queue", dashboard.pendingLeaves.toString(), Icons.Outlined.EventBusy, OrbitAmber, Modifier.weight(1f))
                        }
                    }
                }
                item { OrbitSectionTitle("Quick actions", "Move through your day") }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        QuickAction(Icons.Outlined.Face, "Verify & punch", OrbitViolet, attendance, Modifier.weight(1f))
                        QuickAction(Icons.Outlined.BeachAccess, "Request leave", OrbitMint, leave, Modifier.weight(1f))
                        QuickAction(Icons.AutoMirrored.Outlined.ReceiptLong, "View payslip", OrbitRose, pay, Modifier.weight(1f))
                    }
                }
                if (me.user.canOpenPeopleDirectory() || me.user.hasPermission("workflow.review")) {
                    item { OrbitSectionTitle("Management tools", "Only tools allowed for your role") }
                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            if (me.user.canOpenPeopleDirectory()) {
                                QuickAction(Icons.Outlined.Groups, "People directory", OrbitCyan, people, Modifier.weight(1f))
                            }
                            if (me.user.hasPermission("workflow.review")) {
                                QuickAction(Icons.Outlined.Approval, "Approval inbox", OrbitMint, approvals, Modifier.weight(1f))
                            }
                        }
                    }
                }
                if (dashboard.announcements.isNotEmpty()) item { OrbitSectionTitle("Company feed", "What everyone should know") }
                items(dashboard.announcements, key = { it.id }) { announcement ->
                    OrbitGlassCard(Modifier.fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Box(Modifier.size(40.dp).background(OrbitViolet.copy(alpha = .1f), RoundedCornerShape(13.dp)), contentAlignment = Alignment.Center) {
                                Icon(Icons.Outlined.Campaign, null, tint = OrbitViolet)
                            }
                            Column(Modifier.weight(1f)) {
                                Text(announcement.title, style = MaterialTheme.typography.titleMedium, color = OrbitInk)
                                Spacer(Modifier.height(4.dp))
                                Text(announcement.content, maxLines = 3, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall, color = OrbitMuted)
                            }
                            OrbitStatusBadge(announcement.priority, if (announcement.priority == "HIGH") OrbitRose else OrbitCyan)
                        }
                    }
                }
                if (dashboard.holidays.isNotEmpty()) item { OrbitSectionTitle("Moments ahead", "Upcoming holidays") }
                items(dashboard.holidays, key = { it.id }) { holiday ->
                    OrbitListItem(
                        headline = { Text(holiday.name, fontWeight = FontWeight.Bold) },
                        supporting = { Text(holiday.date.prettyDate()) },
                        leading = { Box(Modifier.size(42.dp).background(OrbitAmber.copy(alpha = .12f), RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Celebration, null, tint = OrbitAmber) } },
                        trailing = { Icon(Icons.AutoMirrored.Outlined.ArrowForwardIos, null, tint = OrbitMuted, modifier = Modifier.size(14.dp)) },
                    )
                }
            }
        }
    }
}

private fun greeting(): String = when (java.time.LocalTime.now().hour) {
    in 5..11 -> "morning"
    in 12..16 -> "afternoon"
    else -> "evening"
}

@Composable
private fun QuickAction(icon: ImageVector, label: String, color: Color, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Surface(onClick = onClick, modifier = modifier, shape = RoundedCornerShape(20.dp), color = color.copy(alpha = .09f), border = BorderStroke(1.dp, color.copy(alpha = .15f))) {
        Column(Modifier.padding(horizontal = 11.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
            Icon(icon, null, tint = color, modifier = Modifier.size(23.dp))
            Text(label, style = MaterialTheme.typography.labelMedium, color = OrbitInk, maxLines = 2)
        }
    }
}

@Composable
fun UnlinkedEmployeeNotice() {
    OrbitGlassCard(Modifier.fillMaxWidth()) {
        Icon(Icons.Outlined.Person, null, tint = OrbitAmber, modifier = Modifier.size(28.dp))
        Spacer(Modifier.height(8.dp))
        Text("No employee profile linked", style = MaterialTheme.typography.titleMedium)
        Text(
            "Administrator accounts created during workspace setup do not have a personal employee profile by default. Onboard an employee record with your email in People Directory to use personal attendance, leave, payslips, and expenses.",
            style = MaterialTheme.typography.bodySmall,
            color = OrbitMuted,
        )
    }
}

@Composable
fun AttendanceScreen(verifyAttendance: (String, (AttendanceVerificationResult) -> Unit) -> Unit, hasEmployeeProfile: Boolean = true, vm: AttendanceViewModel = hiltViewModel()) {
    if (!hasEmployeeProfile) {
        Page("SECURE ATTENDANCE", "Your time, verified", "Face + GPS protected") { UnlinkedEmployeeNotice() }
        return
    }
    val state by vm.state.collectAsState()
    val tracking by vm.tracking.collectAsState()
    var confirmation by remember { mutableStateOf<String?>(null) }
    var proof by remember { mutableStateOf<AttendanceVerificationProof?>(null) }
    var verificationInProgress by remember { mutableStateOf(false) }
    var verificationMessage by remember { mutableStateOf("Your HR-approved face and precise location are required for every punch.") }
    val verificationColor by animateColorAsState(if (proof != null) OrbitMint else OrbitViolet, label = "verificationColor")
    val today = LocalDate.now().toString()
    val todayRecord = state.data.orEmpty().firstOrNull { it.date.take(10) == today }
    val hasClockedIn = todayRecord?.clockInTime != null
    val hasClockedOut = todayRecord?.clockOutTime != null
    val canClockIn = !state.loading && (!hasClockedIn || hasClockedOut)
    val canClockOut = !state.loading && hasClockedIn && !hasClockedOut
    val canVerify = canClockIn || canClockOut
    val nextAction = if (canClockOut) "CLOCK_OUT" else "CLOCK_IN"

    LaunchedEffect(proof?.verifiedAtMillis) {
        if (proof != null) {
            delay(60_000)
            proof = null
            verificationMessage = "Verification expired. Match your face again before attendance."
        }
    }

    val pendingOfflineCount by vm.pendingOfflineCount.collectAsState()

    Page("SECURE ATTENDANCE", "Your time, verified", "Face + GPS protected", action = { OrbitIconButton(Icons.Outlined.Refresh, "Refresh", vm::refresh) }) {
        LazyColumn(verticalArrangement = Arrangement.spacedBy(14.dp), contentPadding = PaddingValues(bottom = 20.dp)) {
            if (pendingOfflineCount > 0) {
                item {
                    Surface(shape = RoundedCornerShape(16.dp), color = OrbitAmber.copy(alpha = .12f)) {
                        Row(Modifier.fillMaxWidth().padding(13.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.CloudQueue, null, tint = OrbitAmber)
                            Spacer(Modifier.width(9.dp))
                            Column {
                                Text("$pendingOfflineCount offline ${if (pendingOfflineCount == 1) "punch" else "punches"} queued", fontWeight = FontWeight.Bold)
                                Text("Saved securely on this phone. Syncs automatically as soon as internet reconnects.", style = MaterialTheme.typography.bodySmall, color = OrbitMuted)
                            }
                        }
                    }
                }
            }
            item{Surface(shape=RoundedCornerShape(16.dp),color=if(tracking?.enabled==true)OrbitAmber.copy(alpha=.12f)else Color.White){Row(Modifier.fillMaxWidth().padding(13.dp),verticalAlignment=Alignment.CenterVertically){Icon(Icons.Outlined.Route,null,tint=if(tracking?.enabled==true)OrbitAmber else OrbitMuted);Spacer(Modifier.width(9.dp));Column{Text(if(tracking?.active==true)"Workday route tracking is active" else if(tracking?.enabled==true)"Workday route tracking is enabled" else "Workday route tracking is off",fontWeight=FontWeight.Bold);Text(if(tracking?.active==true)"A persistent notification remains until clock-out." else "Tracking can run only between clock-in and clock-out.",style=MaterialTheme.typography.bodySmall,color=OrbitMuted)}}}}
            state.error?.let { message -> item {
                Surface(shape = RoundedCornerShape(16.dp), color = OrbitRose.copy(alpha = .1f)) {
                    Row(Modifier.fillMaxWidth().padding(13.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                        Icon(Icons.Outlined.ErrorOutline, null, tint = OrbitRose)
                        Text(message, style = MaterialTheme.typography.bodySmall, color = Color(0xFFB93259))
                    }
                }
            } }
            item {
                Surface(shape = RoundedCornerShape(30.dp), color = Color.Transparent, modifier = Modifier.fillMaxWidth().shadow(12.dp, RoundedCornerShape(30.dp), spotColor = verificationColor.copy(alpha = .35f))) {
                    Box(Modifier.background(if (proof != null) Brush.linearGradient(listOf(Color(0xFF075D4A), OrbitMint)) else OrbitHeroBrush).padding(21.dp)) {
                        Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(Modifier.size(76.dp).background(Color.White.copy(alpha = .12f), CircleShape), contentAlignment = Alignment.Center) {
                                    Box(Modifier.size(60.dp).background(Color.White.copy(alpha = .10f), CircleShape), contentAlignment = Alignment.Center) {
                                        Icon(if (proof != null) Icons.Outlined.VerifiedUser else Icons.Outlined.Face, null, tint = Color.White, modifier = Modifier.size(32.dp))
                                    }
                                }
                                Spacer(Modifier.width(16.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(if (proof != null) "Identity verified" else "Ready to verify", style = MaterialTheme.typography.headlineSmall, color = Color.White)
                                    Text(verificationMessage, style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = .72f))
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                VerifyStep(Icons.Outlined.Face, "Live face", proof != null, Modifier.weight(1f))
                                VerifyStep(Icons.Outlined.VerifiedUser, "Employee match", proof != null, Modifier.weight(1f))
                                VerifyStep(Icons.Outlined.MyLocation, "Precise GPS", proof != null, Modifier.weight(1f))
                            }
                            AnimatedVisibility(proof != null) {
                                val verified = proof
                                if (verified != null) Text("GPS ${"%.5f".format(verified.latitude)}, ${"%.5f".format(verified.longitude)} · ±${verified.accuracyMeters.toInt()}m", color = Color.White.copy(alpha = .72f), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
            item {
                Button(
                    onClick = {
                        verificationInProgress = true
                        verificationMessage = "Opening secure face and location verification…"
                        verifyAttendance(nextAction) { result ->
                            verificationInProgress = false
                            when (result) {
                                is AttendanceVerificationResult.Verified -> { proof = result.proof; verificationMessage = "Employee face matched. ${if (result.proof.action == "CLOCK_IN") "Clock-in" else "Clock-out"} is unlocked for 60 seconds." }
                                is AttendanceVerificationResult.Failed -> { proof = null; verificationMessage = result.message }
                            }
                        }
                    },
                    enabled = !verificationInProgress && canVerify,
                    modifier = Modifier.fillMaxWidth().height(54.dp),
                    shape = RoundedCornerShape(18.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = verificationColor),
                ) {
                    if (verificationInProgress) CircularProgressIndicator(Modifier.size(19.dp), color = Color.White, strokeWidth = 2.dp) else Icon(Icons.Outlined.CenterFocusStrong, null)
                    Spacer(Modifier.width(9.dp))
                    Text(if (verificationInProgress) "Matching employee face securely…" else if (proof != null) "Verified — ready to ${if (nextAction == "CLOCK_IN") (if (hasClockedOut) "clock in again" else "clock in") else "clock out"}" else if (hasClockedIn && !hasClockedOut) "Verify face & location for clock-out" else if (hasClockedOut) "Verify face & location to clock in again" else "Verify face & location for clock-in")
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(11.dp)) {
                    Button(onClick = { confirmation = "CLOCK_IN" }, enabled = proof?.action == "CLOCK_IN" && canClockIn, modifier = Modifier.weight(1f).height(54.dp), shape = RoundedCornerShape(18.dp), colors = ButtonDefaults.buttonColors(containerColor = OrbitInk)) {
                        Icon(Icons.AutoMirrored.Outlined.Login, null); Spacer(Modifier.width(7.dp)); Text(if (hasClockedIn && !hasClockedOut) "Clocked in" else if (hasClockedOut) "Clock in again" else "Clock in")
                    }
                    OutlinedButton(onClick = { confirmation = "CLOCK_OUT" }, enabled = proof?.action == "CLOCK_OUT" && canClockOut, modifier = Modifier.weight(1f).height(54.dp), shape = RoundedCornerShape(18.dp), border = BorderStroke(1.dp, OrbitInk)) {
                        Icon(Icons.AutoMirrored.Outlined.Logout, null); Spacer(Modifier.width(7.dp)); Text(if (hasClockedOut) "Clocked out" else "Clock out")
                    }
                }
            }
            item { OrbitSectionTitle("Your timeline", "Server-recorded attendance history") }
            when {
                state.loading && state.data == null -> item { Box(Modifier.fillMaxWidth().height(100.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = OrbitViolet) } }
                state.data.isNullOrEmpty() -> item { EmptyState(Icons.Outlined.Schedule, "No attendance yet", "Your first verified punch will appear here.") }
                else -> items(state.data.orEmpty(), key = { it.id }) { record -> AttendanceHistoryCard(record) }
            }
        }
    }

    confirmation?.let { action ->
        AlertDialog(
            onDismissRequest = { confirmation = null },
            shape = RoundedCornerShape(28.dp),
            icon = { Icon(if (action == "CLOCK_IN") Icons.AutoMirrored.Outlined.Login else Icons.AutoMirrored.Outlined.Logout, null, tint = OrbitViolet) },
            title = { Text(if (action == "CLOCK_IN") "Start your workday?" else "Finish your workday?") },
            text = { Text("OrbitHR will consume this one-time employee face match and record GPS plus authoritative server time.") },
            confirmButton = {
                Button(onClick = {
                    val verifiedProof = proof
                    confirmation = null
                    if (verifiedProof?.action == action && ((action == "CLOCK_IN" && canClockIn) || (action == "CLOCK_OUT" && canClockOut))) {
                        proof = null
                        verificationMessage = "Your HR-approved face and precise location are required for every punch."
                        vm.punch(action, verifiedProof)
                    }
                }, enabled = proof?.action == action && if (action == "CLOCK_IN") canClockIn else canClockOut) { Text("Confirm") }
            },
            dismissButton = { TextButton(onClick = { confirmation = null }) { Text("Not now") } },
        )
    }
}

@Composable
private fun RowScope.VerifyStep(icon: ImageVector, label: String, verified: Boolean, modifier: Modifier = Modifier) {
    Surface(modifier, shape = RoundedCornerShape(15.dp), color = Color.White.copy(alpha = .1f)) {
        Column(Modifier.padding(10.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(if (verified) Icons.Outlined.CheckCircle else icon, null, tint = if (verified) Color.White else OrbitCyan, modifier = Modifier.size(18.dp))
            Text(label, color = Color.White, style = MaterialTheme.typography.labelMedium, maxLines = 1)
        }
    }
}

@Composable
private fun AttendanceHistoryCard(record: AttendanceDto) {
    OrbitGlassCard(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(48.dp).background(orbitStatusColor(record.status).copy(alpha = .1f), RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.Schedule, null, tint = orbitStatusColor(record.status))
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(record.date.prettyDate(), style = MaterialTheme.typography.titleMedium, color = OrbitInk)
                Text("${record.clockInTime.asLocalAttendanceTime()}  →  ${record.clockOutTime.asLocalAttendanceTime()}", style = MaterialTheme.typography.bodySmall, color = OrbitMuted)
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(5.dp)) {
                OrbitStatusBadge(record.status, orbitStatusColor(record.status))
                Text(record.workedTime(), style = MaterialTheme.typography.labelMedium, color = OrbitInk)
            }
        }
        if (record.status == "PENDING_SYNC") {
            Spacer(Modifier.height(11.dp)); HorizontalDivider(color = Color(0xFFEEEFF5)); Spacer(Modifier.height(9.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.CloudQueue, null, tint = OrbitAmber, modifier = Modifier.size(15.dp)); Spacer(Modifier.width(6.dp))
                Text("Queued offline · Syncs automatically", style = MaterialTheme.typography.bodySmall, color = OrbitAmber)
                Spacer(Modifier.weight(1f)); Text(record.source.replace('_', ' '), style = MaterialTheme.typography.labelMedium, color = OrbitMuted)
            }
        } else if (record.faceAuthVerified) {
            Spacer(Modifier.height(11.dp)); HorizontalDivider(color = Color(0xFFEEEFF5)); Spacer(Modifier.height(9.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.VerifiedUser, null, tint = OrbitMint, modifier = Modifier.size(15.dp)); Spacer(Modifier.width(6.dp))
                Text("Face + location verified", style = MaterialTheme.typography.bodySmall, color = OrbitMint)
                Spacer(Modifier.weight(1f)); Text(record.source.replace('_', ' '), style = MaterialTheme.typography.labelMedium, color = OrbitMuted)
            }
        }
    }
}

@Composable
fun LeaveScreen(hasEmployeeProfile: Boolean = true, vm: LeaveViewModel = hiltViewModel()) {
    if (!hasEmployeeProfile) {
        Page("TIME AWAY", "Leave, without the wait", "Plan time off with clarity") { UnlinkedEmployeeNotice() }
        return
    }
    val state by vm.state.collectAsState()
    var showForm by remember { mutableStateOf(false) }
    Page("TIME AWAY", "Leave, without the wait", "Plan time off with clarity", action = { OrbitIconButton(Icons.Outlined.Add, "Apply for leave") { showForm = true } }) {
        StateBody(state, vm::refresh) { data ->
            LazyColumn(verticalArrangement = Arrangement.spacedBy(14.dp), contentPadding = PaddingValues(bottom = 20.dp)) {
                item {
                    Surface(shape = RoundedCornerShape(28.dp), color = Color.Transparent, modifier = Modifier.fillMaxWidth()) {
                        Box(Modifier.background(Brush.linearGradient(listOf(Color(0xFF08755B), OrbitMint))).padding(21.dp)) {
                            Column(verticalArrangement = Arrangement.spacedBy(13.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Outlined.WbSunny, null, tint = OrbitAmber, modifier = Modifier.size(28.dp)); Spacer(Modifier.weight(1f)); OrbitStatusBadge("${data.requests.count { it.status == "PENDING" }} pending", Color.White)
                                }
                                Text("Rest is part of\ngreat work.", style = MaterialTheme.typography.headlineMedium, color = Color.White)
                                Text("Explore your leave policies and track every request in one place.", color = Color.White.copy(alpha = .72f), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
                item { OrbitSectionTitle("Your policies", "Annual allowance") }
                item {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(end = 4.dp)) {
                        items(data.types, key = { it.id }) { type ->
                            Surface(shape = RoundedCornerShape(20.dp), color = Color.White, border = BorderStroke(1.dp, Color(0xFFE9EAF2)), modifier = Modifier.width(150.dp)) {
                                Column(Modifier.padding(15.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                                    Icon(if (type.isPaid) Icons.Outlined.Paid else Icons.AutoMirrored.Outlined.EventNote, null, tint = if (type.isPaid) OrbitMint else OrbitViolet)
                                    Text(type.name, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    val balance = data.balances.firstOrNull { it.leaveTypeId == type.id }
                                    Text("${balance?.available?.let { "%.1f".format(it) } ?: type.daysAllowedPerYear} days available", style = MaterialTheme.typography.bodySmall, color = OrbitMuted)
                                }
                            }
                        }
                    }
                }
                item { OrbitSectionTitle("My requests", "Latest status updates") }
                if (data.requests.isEmpty()) item { EmptyState(Icons.Outlined.BeachAccess, "No leave requests", "When you need time away, begin here.") }
                items(data.requests, key = { it.id }) { request ->
                    OrbitListItem(
                        headline = { Text(request.leaveType?.name ?: "Leave", fontWeight = FontWeight.Bold) },
                        supporting = { Text("${request.startDate.prettyDate()} → ${request.endDate.prettyDate()} · ${request.totalDays.toInt()} day${if (request.totalDays == 1.0) "" else "s"}") },
                        leading = { Box(Modifier.size(42.dp).background(orbitStatusColor(request.status).copy(alpha = .1f), RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.EventAvailable, null, tint = orbitStatusColor(request.status)) } },
                        trailing = { OrbitStatusBadge(request.status, orbitStatusColor(request.status)) },
                    )
                }
            }
        }
    }
    if (showForm) LeaveDialog(state.data?.types.orEmpty(), { showForm = false }) { vm.apply(it); showForm = false }
}

@Composable
private fun LeaveDialog(types: List<LeaveTypeDto>, dismiss: () -> Unit, submit: (ApplyLeaveRequest) -> Unit) {
    var type by remember(types) { mutableStateOf(types.firstOrNull()?.id.orEmpty()) }
    var typeMenuOpen by remember { mutableStateOf(false) }
    var start by remember { mutableStateOf(LocalDate.now().toString()) }
    var end by remember { mutableStateOf(LocalDate.now().toString()) }
    var reason by remember { mutableStateOf("") }
    AlertDialog(onDismissRequest = dismiss, shape = RoundedCornerShape(28.dp), icon = { Icon(Icons.Outlined.BeachAccess, null, tint = OrbitMint) }, title = { Text("Plan your time away") }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Leave category", style = MaterialTheme.typography.labelMedium, color = OrbitMuted)
            Box(Modifier.fillMaxWidth()) {
                OutlinedButton(onClick = { typeMenuOpen = true }, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(15.dp), enabled = types.isNotEmpty()) {
                    Text(types.firstOrNull { it.id == type }?.name ?: "No categories available", modifier = Modifier.weight(1f))
                    Icon(Icons.Outlined.ArrowDropDown, null)
                }
                DropdownMenu(expanded = typeMenuOpen, onDismissRequest = { typeMenuOpen = false }) {
                    types.forEach { option ->
                        DropdownMenuItem(
                            text = { Column { Text(option.name, fontWeight = FontWeight.SemiBold); Text("${option.daysAllowedPerYear} days / year", style = MaterialTheme.typography.labelSmall, color = OrbitMuted) } },
                            onClick = { type = option.id; typeMenuOpen = false },
                            leadingIcon = { Icon(if (option.isPaid) Icons.Outlined.Paid else Icons.AutoMirrored.Outlined.EventNote, null, tint = if (option.isPaid) OrbitMint else OrbitViolet) },
                        )
                    }
                }
            }
            OutlinedTextField(start, { start = it }, label = { Text("Start date (YYYY-MM-DD)") }, shape = RoundedCornerShape(15.dp), singleLine = true)
            OutlinedTextField(end, { end = it }, label = { Text("End date (YYYY-MM-DD)") }, shape = RoundedCornerShape(15.dp), singleLine = true)
            OutlinedTextField(reason, { reason = it }, label = { Text("Reason") }, shape = RoundedCornerShape(15.dp), minLines = 2)
        }
    }, confirmButton = { Button(onClick = { submit(ApplyLeaveRequest(type, start, end, reason)) }, enabled = type.isNotBlank() && reason.length >= 3) { Text("Submit request") } }, dismissButton = { TextButton(onClick = dismiss) { Text("Cancel") } })
}

@Composable
fun PayslipScreen(
    hasEmployeeProfile: Boolean = true,
    onViewPdf: ((title: String, type: String, id: String) -> Unit)? = null,
    vm: PayViewModel = hiltViewModel()
) {
    if (!hasEmployeeProfile) {
        Page("COMPENSATION", "My pay", "Published statements and year-to-date totals") { UnlinkedEmployeeNotice() }
        return
    }
    val state by vm.state.collectAsState()
    val form16State by vm.form16State.collectAsState()
    var payTab by remember { mutableStateOf("PAYSLIPS") }

    Page("COMPENSATION", "My pay", "Published statements and year-to-date totals") {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(bottom = 12.dp)) {
            FilterChip(
                selected = payTab == "PAYSLIPS",
                onClick = { payTab = "PAYSLIPS" },
                label = { Text("Monthly Payslips") },
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = OrbitViolet,
                    selectedLabelColor = Color.White
                )
            )
            FilterChip(
                selected = payTab == "FORM16",
                onClick = { payTab = "FORM16" },
                label = { Text("Form 16 (TDS)") },
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = OrbitViolet,
                    selectedLabelColor = Color.White
                )
            )
        }

        if (payTab == "FORM16") {
            StateBody(form16State, retry = vm::refreshForm16) { form16List ->
                if (form16List.isEmpty()) {
                    EmptyState(Icons.Outlined.Description, "No Form 16 published", "Your payroll administrator has not published Form 16 documents for your profile yet.")
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(14.dp), contentPadding = PaddingValues(bottom = 20.dp)) {
                        items(form16List, key = { it.id }) { f16 ->
                            Surface(
                                shape = RoundedCornerShape(22.dp),
                                color = Color(0xFF1D2145),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Box(
                                            modifier = Modifier.size(44.dp).background(OrbitCyan.copy(alpha = 0.15f), RoundedCornerShape(12.dp)),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(Icons.Outlined.Description, contentDescription = null, tint = OrbitCyan, modifier = Modifier.size(24.dp))
                                        }
                                        Spacer(Modifier.width(12.dp))
                                        Column(Modifier.weight(1f)) {
                                            Text("Financial Year ${f16.financialYear}", fontWeight = FontWeight.Bold, color = Color.White, style = MaterialTheme.typography.titleMedium)
                                            Text("Certificate of TDS u/s 203", color = OrbitMuted, style = MaterialTheme.typography.bodySmall)
                                        }
                                        OrbitStatusBadge("PUBLISHED", OrbitMint)
                                    }

                                    HorizontalDivider(color = Color(0xFF282F45))

                                    Button(
                                        onClick = { onViewPdf?.invoke("Form 16 - FY ${f16.financialYear}", "FORM16", f16.id) },
                                        modifier = Modifier.fillMaxWidth(),
                                        colors = ButtonDefaults.buttonColors(containerColor = OrbitCyan, contentColor = Color(0xFF1D2145)),
                                        shape = RoundedCornerShape(12.dp)
                                    ) {
                                        Icon(Icons.Outlined.PictureAsPdf, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(8.dp))
                                        Text("View Form 16 Part B PDF", fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } else {
            StateBody(state, retry = vm::refresh) { payslips ->
                if (payslips.isEmpty()) EmptyState(Icons.Outlined.AccountBalanceWallet, "No published payslips", "Your payroll team has not published a payslip yet.")
                else {
                    var selectedId by remember(payslips) { mutableStateOf(payslips.first().id) }
                    var showAmounts by remember { mutableStateOf(false) }
                    val selected = payslips.firstOrNull { it.id == selectedId } ?: payslips.first()
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(14.dp), contentPadding = PaddingValues(bottom = 20.dp)) {
                        item {
                            val latest = payslips.first()
                            Surface(shape = RoundedCornerShape(30.dp), color = Color.Transparent, modifier = Modifier.fillMaxWidth().shadow(12.dp, RoundedCornerShape(30.dp), spotColor = Color(0x443E36C8))) {
                                Box(Modifier.background(Brush.linearGradient(listOf(Color(0xFF1D2145), OrbitIndigo, OrbitViolet))).padding(22.dp)) {
                                    Column(verticalArrangement = Arrangement.spacedBy(13.dp)) {
                                        Row(verticalAlignment = Alignment.CenterVertically) { Text("LATEST TAKE-HOME PAY", style = MaterialTheme.typography.labelMedium, color = OrbitCyan); Spacer(Modifier.weight(1f)); TextButton(onClick = { showAmounts = !showAmounts }) { Icon(if (showAmounts) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility, null, tint = Color.White); Spacer(Modifier.width(5.dp)); Text(if (showAmounts) "Hide" else "Show", color = Color.White) } }
                                        Text(if (showAmounts) latest.netSalary.money() else "₹ ••••••", style = MaterialTheme.typography.displaySmall, color = Color.White)
                                        Row { Text(latest.month, style = MaterialTheme.typography.titleMedium, color = Color.White.copy(alpha = .75f)); Spacer(Modifier.weight(1f)); OrbitStatusBadge(latest.status, Color.White) }
                                        HorizontalDivider(color = Color.White.copy(alpha = .14f))
                                        Row {
                                            PayMetric("Gross", latest.grossSalary, showAmounts, Modifier.weight(1f))
                                            PayMetric("Deductions", latest.totalDeductions, showAmounts, Modifier.weight(1f))
                                        }
                                    }
                                }
                            }
                        }
                        item { OrbitSectionTitle("Payslip archive", "Choose a month for the full statement") }
                        items(payslips, key = { it.id }) { payslip ->
                            OrbitListItem(
                                headline = { Text(payslip.month, fontWeight = FontWeight.Bold) },
                                supporting = { Text(if (showAmounts) "Gross ${payslip.grossSalary.money()} · Deductions ${payslip.totalDeductions.money()}" else "Published salary statement") },
                                leading = { Box(Modifier.size(42.dp).background(OrbitViolet.copy(alpha = .1f), RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Description, null, tint = OrbitViolet) } },
                                trailing = { Column(horizontalAlignment = Alignment.End) { Text(if (showAmounts) payslip.netSalary.money() else "••••••", fontWeight = FontWeight.Bold); Text(payslip.status, style = MaterialTheme.typography.labelMedium, color = orbitStatusColor(payslip.status)) } },
                                onClick = { selectedId = payslip.id },
                            )
                        }
                        item { OrbitSectionTitle("Statement details", selected.month) }
                        item {
                            Button(
                                onClick = { onViewPdf?.invoke("Payslip ${selected.month}", "PAYSLIP", selected.id) },
                                modifier = Modifier.fillMaxWidth(),
                                colors = ButtonDefaults.buttonColors(containerColor = OrbitViolet, contentColor = Color.White),
                                shape = RoundedCornerShape(14.dp)
                            ) {
                                Icon(Icons.Outlined.PictureAsPdf, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Text("View Official Payslip PDF", fontWeight = FontWeight.Bold)
                            }
                        }
                        item {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                PaySummaryCard("Gross", selected.grossSalary, showAmounts, OrbitCyan, Modifier.weight(1f))
                                PaySummaryCard("Deductions", selected.totalDeductions, showAmounts, OrbitRose, Modifier.weight(1f))
                                PaySummaryCard("Net pay", selected.netSalary, showAmounts, OrbitMint, Modifier.weight(1f))
                            }
                        }
                        item {
                            Surface(shape = RoundedCornerShape(22.dp), color = Color.White, border = BorderStroke(1.dp, Color(0xFFE9EAF2))) {
                                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Text("Pay period", fontWeight = FontWeight.Bold)
                                    PayFact("Working days", selected.workingDays.toString())
                                    PayFact("Paid attendance", "${selected.presentDays} present · ${selected.paidLeaveDays} paid leave")
                                    PayFact("Unpaid days", selected.unpaidDays.toString())
                                    PayFact("Payment date", selected.paymentDate?.prettyDate() ?: "Not recorded")
                                }
                            }
                        }
                        item { PayComponents("Earnings", "EARNING", selected, showAmounts, OrbitMint) }
                        item { PayComponents("Deductions", "DEDUCTION", selected, showAmounts, OrbitRose) }
                        if (selected.componentMeta.any { it.value.kind == "EMPLOYER_CONTRIBUTION" }) item { PayComponents("Employer contributions", "EMPLOYER_CONTRIBUTION", selected, showAmounts, OrbitViolet) }
                        item {
                            Surface(shape = RoundedCornerShape(22.dp), color = OrbitMint.copy(alpha = .1f), border = BorderStroke(1.dp, OrbitMint.copy(alpha = .3f))) {
                                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                                    Text("Year to date", fontWeight = FontWeight.Bold, color = OrbitInk)
                                    PayFact("Gross earnings", if (showAmounts) selected.ytdGross.money() else "₹ ••••••")
                                    PayFact("Deductions", if (showAmounts) selected.ytdDeductions.money() else "₹ ••••••")
                                    PayFact("Net pay", if (showAmounts) selected.ytdNet.money() else "₹ ••••••", true)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RowScope.PayMetric(label: String, value: Double, visible: Boolean, modifier: Modifier = Modifier) {
    Column(modifier) { Text(label, style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = .58f)); Text(if (visible) value.money() else "₹ ••••", style = MaterialTheme.typography.titleMedium, color = Color.White) }
}

@Composable private fun PaySummaryCard(label: String, amount: Double, visible: Boolean, color: Color, modifier: Modifier = Modifier) {
    Surface(modifier, shape = RoundedCornerShape(18.dp), color = color.copy(alpha = .1f)) { Column(Modifier.padding(12.dp)) { Text(label, style = MaterialTheme.typography.labelSmall, color = OrbitMuted); Text(if (visible) amount.money() else "₹ ••••", fontWeight = FontWeight.Bold, color = OrbitInk, maxLines = 1) } }
}

@Composable private fun PayFact(label: String, value: String, strong: Boolean = false) {
    Row(Modifier.fillMaxWidth()) { Text(label, color = OrbitMuted, style = MaterialTheme.typography.bodySmall); Spacer(Modifier.weight(1f)); Text(value, fontWeight = if (strong) FontWeight.Bold else FontWeight.Medium, style = MaterialTheme.typography.bodySmall, color = if (strong) OrbitMint else OrbitInk) }
}

@Composable private fun PayComponents(title: String, kind: String, payslip: PayslipDto, visible: Boolean, color: Color) {
    val rows = payslip.breakdown.filter { (code, amount) -> amount != 0.0 && payslip.componentMeta[code]?.kind == kind }
    Surface(shape = RoundedCornerShape(22.dp), color = Color.White, border = BorderStroke(1.dp, Color(0xFFE9EAF2))) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) { Box(Modifier.size(9.dp).background(color, CircleShape)); Spacer(Modifier.width(8.dp)); Text(title, fontWeight = FontWeight.Bold) }
            if (rows.isEmpty()) Text("No components for this period", style = MaterialTheme.typography.bodySmall, color = OrbitMuted)
            rows.forEach { (code, amount) ->
                Row(Modifier.fillMaxWidth()) {
                    Column(Modifier.weight(1f)) { Text(payslip.componentMeta[code]?.name ?: code, style = MaterialTheme.typography.bodySmall); Text("YTD ${if (visible) (payslip.ytdBreakdown[code] ?: 0.0).money() else "₹ ••••"}", style = MaterialTheme.typography.labelSmall, color = OrbitMuted) }
                    Text(if (visible) amount.money() else "₹ ••••", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}

@Composable
fun ExpenseScreen(back: () -> Unit, hasEmployeeProfile: Boolean = true, vm: ExpenseViewModel = hiltViewModel()) {
    if (!hasEmployeeProfile) {
        Page("REIMBURSEMENTS", "Expense claims", "Submit and track spending", action = { OrbitIconButton(Icons.AutoMirrored.Outlined.ArrowBack, "Back", back) }) { UnlinkedEmployeeNotice() }
        return
    }
    val state by vm.state.collectAsState()
    var showForm by remember { mutableStateOf(false) }
    Page("REIMBURSEMENTS", "Expense claims", "Submit and track spending", action = { Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { OrbitIconButton(Icons.AutoMirrored.Outlined.ArrowBack, "Back", back); OrbitIconButton(Icons.Outlined.Add, "Submit expense") { showForm = true } } }) {
        StateBody(state, vm::refresh) { expenses ->
            if (expenses.isEmpty()) EmptyState(Icons.AutoMirrored.Outlined.ReceiptLong, "No expense claims", "Your submitted business expenses will appear here.")
            else LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(bottom = 20.dp)) {
                items(expenses, key = { it.id }) { expense -> OrbitListItem(
                    headline = { Text(expense.title, fontWeight = FontWeight.Bold) },
                    supporting = { Text("${expense.category.replace('_', ' ')} · ${expense.expenseDate.prettyDate()}") },
                    leading = { Box(Modifier.size(42.dp).background(OrbitAmber.copy(alpha = .1f), RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Receipt, null, tint = OrbitAmber) } },
                    trailing = { Column(horizontalAlignment = Alignment.End) { Text("₹${"%,.0f".format(expense.amount)}", fontWeight = FontWeight.Bold); OrbitStatusBadge(expense.status, orbitStatusColor(expense.status)) } },
                ) }
            }
        }
    }
    if (showForm) ExpenseDialog({ showForm = false }) { vm.submit(it); showForm = false }
}

@Composable
private fun ExpenseDialog(dismiss: () -> Unit, submit: (SubmitExpenseRequest) -> Unit) {
    var title by remember { mutableStateOf("") }
    var amount by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }
    AlertDialog(onDismissRequest = dismiss, shape = RoundedCornerShape(28.dp), icon = { Icon(Icons.AutoMirrored.Outlined.ReceiptLong, null, tint = OrbitAmber) }, title = { Text("New expense claim") }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
            OutlinedTextField(title, { title = it }, label = { Text("Title") }, shape = RoundedCornerShape(15.dp))
            OutlinedTextField(amount, { amount = it.filter { c -> c.isDigit() || c == '.' } }, label = { Text("Amount (INR)") }, shape = RoundedCornerShape(15.dp))
            OutlinedTextField(notes, { notes = it }, label = { Text("Notes") }, shape = RoundedCornerShape(15.dp), minLines = 2)
            Text("Receipt upload will be enabled when the authenticated file API is deployed.", style = MaterialTheme.typography.bodySmall, color = OrbitMuted)
        }
    }, confirmButton = { Button(onClick = { submit(SubmitExpenseRequest(title, "MISC", amount.toDoubleOrNull() ?: 0.0, LocalDate.now().toString(), notes)) }, enabled = title.length >= 3 && (amount.toDoubleOrNull() ?: 0.0) > 0) { Text("Submit") } }, dismissButton = { TextButton(onClick = dismiss) { Text("Cancel") } })
}

@Composable
fun MoreScreen(me: MeDto, logout: () -> Unit, expenses: () -> Unit, employees: () -> Unit, attendanceRequests: () -> Unit, approvals: () -> Unit, notifications: () -> Unit, workspace: () -> Unit, payroll:()->Unit, profile:()->Unit, company:()->Unit, security:()->Unit, operations:()->Unit, settings:()->Unit, assets: () -> Unit = {}, billing: () -> Unit = {}, roles: () -> Unit = {}) {
    Page(me.user.mobileWorkspaceTitle(), "More from OrbitHR", "Profile and permitted tools") {
        LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 20.dp)) {
            item {
                Surface(shape = RoundedCornerShape(28.dp), color = Color.Transparent, modifier = Modifier.fillMaxWidth()) {
                    Box(Modifier.background(OrbitHeroBrush).padding(20.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(60.dp).background(Color.White.copy(alpha = .15f), CircleShape), contentAlignment = Alignment.Center) {
                                Text(me.user.fullName.split(' ').mapNotNull { it.firstOrNull()?.uppercase() }.take(2).joinToString(""), color = Color.White, style = MaterialTheme.typography.titleLarge)
                            }
                            Spacer(Modifier.width(14.dp))
                            Column(Modifier.weight(1f)) { Text(me.user.fullName, style = MaterialTheme.typography.titleLarge, color = Color.White); Text(me.user.email, style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = .68f)); Spacer(Modifier.height(5.dp)); OrbitStatusBadge(me.user.role, OrbitCyan) }
                        }
                    }
                }
            }
            item { OrbitSectionTitle("My account", "Native account and company controls") }
            item { MoreAction(Icons.Outlined.Person, "Profile", "Personal and employment information", OrbitCyan, profile) }
            item { MoreAction(Icons.Outlined.Business, "Company", "Your organization details", OrbitViolet, company) }
            item { MoreAction(Icons.Outlined.Security, "Security", "MFA, sessions and login history", OrbitMint, security) }
            item { MoreAction(Icons.Outlined.Domain, "Company workspace", "Documents, holidays, news, assets and audit", OrbitAmber, operations) }
            if(me.user.hasPermission("company.manage"))item{MoreAction(Icons.Outlined.Settings,"Workspace settings","Legal registration, business hours and policy defaults",OrbitViolet,settings)}
            if(me.user.canManageBilling())item{MoreAction(Icons.Outlined.CreditCard,"Billing & subscription","Current plan, trial days & Razorpay status",OrbitMint,billing)}
            if(me.user.canManageUserRoles())item{MoreAction(Icons.Outlined.ManageAccounts,"User roles & access","Promote HR Managers, Payroll Admins & Managers",OrbitCyan,roles)}
            item { OrbitSectionTitle("Work tools", "Everything else in one place") }
            item { MoreAction(Icons.AutoMirrored.Outlined.ReceiptLong, "Expenses", "Submit and track claims", OrbitAmber, expenses) }
            item { MoreAction(Icons.Outlined.EditCalendar, "Attendance requests", "Regularization, WFH, duty, travel and overtime", OrbitViolet, attendanceRequests) }
            if (me.user.hasPermission("workflow.review")) item { MoreAction(Icons.Outlined.Approval, "Approval inbox", "Review requests assigned to you", OrbitMint, approvals) }
            if (me.user.canOpenPeopleDirectory()) item { MoreAction(Icons.Outlined.Groups, "People directory", if (me.user.hasPermission("employee.manage")) "Employees and onboarding" else "Your permitted team", OrbitCyan, employees) }
            if (me.user.hasPermission("payroll.manage")) item { MoreAction(Icons.Outlined.Calculate, "Payroll processing", "Attendance review, approval and payslip publication", OrbitAmber, payroll) }
            item { MoreAction(Icons.Outlined.Devices, "My assets", "Acknowledge receipt, report issues and request return", OrbitCyan, assets) }
            item { MoreAction(Icons.Outlined.FolderOpen, "Documents, assets & goals", "Your verified records and assigned equipment", OrbitViolet, workspace) }
            item { MoreAction(Icons.Outlined.NotificationsNone, "Notifications", "Your persistent OrbitHR inbox", OrbitMint, notifications) }
            item {
                OutlinedButton(onClick = logout, modifier = Modifier.fillMaxWidth().height(52.dp), shape = RoundedCornerShape(18.dp), border = BorderStroke(1.dp, OrbitRose.copy(alpha = .35f)), colors = ButtonDefaults.outlinedButtonColors(contentColor = OrbitRose)) {
                    Icon(Icons.AutoMirrored.Outlined.Logout, null); Spacer(Modifier.width(8.dp)); Text("Sign out securely")
                }
            }
            item { Text("OrbitHR mobile · ${me.user.mobileWorkspaceTitle().lowercase().replaceFirstChar { it.uppercase() }}", Modifier.fillMaxWidth(), textAlign = androidx.compose.ui.text.style.TextAlign.Center, style = MaterialTheme.typography.bodySmall, color = OrbitMuted) }
        }
    }
}

@Composable
fun PayrollAdminScreen(back:()->Unit,vm:PayrollAdminViewModel=hiltViewModel()){
    val state by vm.state.collectAsState();var month by remember{mutableStateOf(LocalDate.now().toString().take(7))}
    fun label(status:String)=when(status){"DRAFT"->"Review attendance";"ATTENDANCE_REVIEW"->"Finalize attendance";"ATTENDANCE_FINALIZED","ATTENDANCE_LOCKED"->"Calculate";"CALCULATED","REJECTED"->"Submit for approval";"PENDING_APPROVAL"->"Approve";"APPROVED"->"Generate payslips";"PAYSLIP_GENERATED"->"Publish";else->""}
    Page("PAYROLL","Payroll processing","Controlled monthly workflow",action={Row{OrbitIconButton(Icons.AutoMirrored.Outlined.ArrowBack,"Back",back);Spacer(Modifier.width(6.dp));OrbitIconButton(Icons.Outlined.Refresh,"Refresh",vm::refresh)}}){
        Row(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){OutlinedTextField(month,{month=it},Modifier.weight(1f),label={Text("Month YYYY-MM")},singleLine=true);Button(onClick={vm.create(month)},enabled=!state.loading&&month.matches(Regex("\\d{4}-\\d{2}"))){Text("New")}}
        Spacer(Modifier.height(12.dp));state.error?.let{Text(it,color=OrbitRose);Spacer(Modifier.height(8.dp))}
        LazyColumn(verticalArrangement=Arrangement.spacedBy(10.dp),contentPadding=PaddingValues(bottom=20.dp)){items(state.data?.runs.orEmpty(),key={it.id}){run->OrbitGlassCard(Modifier.fillMaxWidth()){Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text(run.month,fontWeight=FontWeight.Bold);Text(run.status.replace('_',' '),style=MaterialTheme.typography.bodySmall,color=OrbitMuted);Text("₹${String.format(Locale.ENGLISH,"%.0f",run.totalNetPayout)} · ${run.totalEmployees} employees",style=MaterialTheme.typography.labelSmall,color=OrbitInk)};val action=label(run.status);if(action.isNotBlank())Button(onClick={vm.advance(run)},enabled=!state.loading){Text(action)}}}}}
    }
}

@Composable
private fun MoreAction(icon: ImageVector, title: String, subtitle: String, color: Color, onClick: () -> Unit, enabled: Boolean = true) {
    OrbitListItem(
        headline = { Text(title, fontWeight = FontWeight.Bold) },
        supporting = { Text(subtitle) },
        leading = { Box(Modifier.size(42.dp).background(color.copy(alpha = .1f), RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) { Icon(icon, null, tint = color) } },
        trailing = { Icon(if (enabled) Icons.AutoMirrored.Outlined.ArrowForwardIos else Icons.Outlined.Lock, null, tint = OrbitMuted, modifier = Modifier.size(15.dp)) },
        enabled = enabled,
        onClick = onClick,
    )
}

@Composable
fun AttendanceRequestsScreen(back:()->Unit,hasEmployeeProfile:Boolean=true,vm:AttendanceRequestViewModel=hiltViewModel()){
    if(!hasEmployeeProfile){
        Page("SELF SERVICE","Attendance requests","Corrections, flexible work and overtime",action={OrbitIconButton(Icons.AutoMirrored.Outlined.ArrowBack,"Back",back)}){UnlinkedEmployeeNotice()}
        return
    }
    val state by vm.state.collectAsState();var show by remember{mutableStateOf(false)}
    Page("SELF SERVICE","Attendance requests","Corrections, flexible work and overtime",action={Row{OrbitIconButton(Icons.AutoMirrored.Outlined.ArrowBack,"Back",back);Spacer(Modifier.width(6.dp));OrbitIconButton(Icons.Outlined.Add,"New request"){show=true}}}){
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){OutlinedButton(onClick={vm.breakAction(true)},modifier=Modifier.weight(1f),shape=RoundedCornerShape(16.dp)){Icon(Icons.Outlined.Coffee,null);Spacer(Modifier.width(6.dp));Text("Start break")};OutlinedButton(onClick={vm.breakAction(false)},modifier=Modifier.weight(1f),shape=RoundedCornerShape(16.dp)){Text("End break")}}
        Spacer(Modifier.height(12.dp));StateBody(state,vm::refresh){requests->LazyColumn(verticalArrangement=Arrangement.spacedBy(9.dp),contentPadding=PaddingValues(bottom=20.dp)){items(requests,key={it.id}){item->OrbitListItem(headline={Text(item.type.replace('_',' '),fontWeight=FontWeight.Bold)},supporting={Text("${item.startDate.take(10)} – ${item.endDate.take(10)}\n${item.reason}",maxLines=2,overflow=TextOverflow.Ellipsis)},leading={Icon(Icons.Outlined.EditCalendar,null,tint=OrbitViolet)},trailing={OrbitStatusBadge(item.status,orbitStatusColor(item.status))})}}}
    };if(show)AttendanceRequestDialog({show=false}){vm.submit(it);show=false}
}

@Composable private fun AttendanceRequestDialog(dismiss:()->Unit,submit:(CreateAttendanceRequest)->Unit){var type by remember{mutableStateOf("REGULARIZATION")};var start by remember{mutableStateOf(LocalDate.now().toString())};var end by remember{mutableStateOf(LocalDate.now().toString())};var reason by remember{mutableStateOf("")};AlertDialog(onDismissRequest=dismiss,shape=RoundedCornerShape(28.dp),title={Text("New attendance request")},text={Column(verticalArrangement=Arrangement.spacedBy(9.dp)){Text("Request type",style=MaterialTheme.typography.labelMedium);LazyRow(horizontalArrangement=Arrangement.spacedBy(6.dp)){items(listOf("REGULARIZATION","WFH","ON_DUTY","BUSINESS_TRAVEL","OVERTIME")){value->FilterChip(selected=type==value,onClick={type=value},label={Text(value.replace('_',' '))})}};OutlinedTextField(start,{start=it},label={Text("Start date (YYYY-MM-DD)")},shape=RoundedCornerShape(15.dp));OutlinedTextField(end,{end=it},label={Text("End date (YYYY-MM-DD)")},shape=RoundedCornerShape(15.dp));OutlinedTextField(reason,{reason=it},label={Text("Reason")},minLines=2,shape=RoundedCornerShape(15.dp))}},confirmButton={Button(onClick={submit(CreateAttendanceRequest(type,start,end,reason))},enabled=reason.length>=3&&runCatching{LocalDate.parse(start)<=LocalDate.parse(end)}.getOrDefault(false)){Text("Submit")}},dismissButton={TextButton(onClick=dismiss){Text("Cancel")}})}

@Composable
fun ApprovalInboxScreen(back:()->Unit,vm:ApprovalViewModel=hiltViewModel()){
    val state by vm.state.collectAsState();var mine by remember{mutableStateOf(false)}
    Page("APPROVALS","Approval inbox","Assigned work and request history",action={OrbitIconButton(Icons.AutoMirrored.Outlined.ArrowBack,"Back",back)}){Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){FilterChip(selected=!mine,onClick={mine=false},label={Text("Assigned")});FilterChip(selected=mine,onClick={mine=true},label={Text("My requests")})};Spacer(Modifier.height(10.dp));StateBody(state,vm::refresh){workspace->if(mine)LazyColumn(verticalArrangement=Arrangement.spacedBy(9.dp)){items(workspace.mine,key={it.id}){item->OrbitListItem(headline={Text(item.title,fontWeight=FontWeight.Bold)},supporting={Text(item.module)},leading={Icon(Icons.Outlined.History,null,tint=OrbitViolet)},trailing={OrbitStatusBadge(item.status,orbitStatusColor(item.status))})}}else LazyColumn(verticalArrangement=Arrangement.spacedBy(9.dp)){items(workspace.inbox,key={it.id}){item->Surface(shape=RoundedCornerShape(20.dp),color=Color.White,modifier=Modifier.fillMaxWidth()){Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){Text(item.instance.module,style=MaterialTheme.typography.labelSmall,color=OrbitViolet);Text(item.instance.title,fontWeight=FontWeight.Bold);Text("Step ${item.sequence}: ${item.step.name}",style=MaterialTheme.typography.bodySmall,color=OrbitMuted);Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){OutlinedButton(onClick={vm.act(item.instance.id,"REJECT",null)},colors=ButtonDefaults.outlinedButtonColors(contentColor=OrbitRose)){Text("Reject")};Button(onClick={vm.act(item.instance.id,"APPROVE",null)},colors=ButtonDefaults.buttonColors(containerColor=OrbitMint)){Text("Approve")}}}}}}}}
}

@Composable
fun NotificationCenterScreen(back:()->Unit,vm:NotificationViewModel=hiltViewModel()){
    val state by vm.state.collectAsState();Page("NOTIFICATIONS","Your inbox","Approvals, payroll, attendance and reminders",action={Row{OrbitIconButton(Icons.AutoMirrored.Outlined.ArrowBack,"Back",back);Spacer(Modifier.width(6.dp));OrbitIconButton(Icons.Outlined.DoneAll,"Mark all read",vm::readAll)}}){StateBody(state,vm::refresh){notifications->if(notifications.isEmpty())EmptyState(Icons.Outlined.NotificationsNone,"Inbox clear","New OrbitHR updates will appear here.")else LazyColumn(verticalArrangement=Arrangement.spacedBy(9.dp),contentPadding=PaddingValues(bottom=20.dp)){items(notifications,key={it.id}){item->Surface(shape=RoundedCornerShape(20.dp),color=if(item.readAt==null)Color.White else Color(0xFFF5F6FA),modifier=Modifier.fillMaxWidth().clickable{vm.read(item.id)}){Row(Modifier.padding(15.dp),verticalAlignment=Alignment.Top){Box(Modifier.size(42.dp).background(OrbitMint.copy(alpha=.12f),RoundedCornerShape(14.dp)),contentAlignment=Alignment.Center){Icon(Icons.Outlined.NotificationsActive,null,tint=OrbitMint)};Spacer(Modifier.width(11.dp));Column(Modifier.weight(1f)){Text(item.title,fontWeight=FontWeight.Bold);Text(item.body,style=MaterialTheme.typography.bodySmall,color=OrbitMuted);Text(item.eventKey.replace('_',' '),style=MaterialTheme.typography.labelSmall,color=OrbitViolet)};if(item.readAt==null)Box(Modifier.size(8.dp).background(OrbitViolet,CircleShape))}}}}}}
}

@Composable
fun MobileWorkspaceScreen(back:()->Unit,vm:MobileWorkspaceViewModel=hiltViewModel()){
    val state by vm.state.collectAsState();var tab by remember{mutableStateOf("DOCUMENTS")};Page("MY WORKSPACE","Documents, assets & goals","Your verified employee records",action={OrbitIconButton(Icons.AutoMirrored.Outlined.ArrowBack,"Back",back)}){Row(horizontalArrangement=Arrangement.spacedBy(7.dp)){listOf("DOCUMENTS","ASSETS","GOALS").forEach{value->FilterChip(selected=tab==value,onClick={tab=value},label={Text(value)})}};Spacer(Modifier.height(10.dp));StateBody(state,vm::refresh){data->LazyColumn(verticalArrangement=Arrangement.spacedBy(9.dp),contentPadding=PaddingValues(bottom=20.dp)){when(tab){"DOCUMENTS"->items(data.documents,key={it.id}){item->OrbitListItem(headline={Text(item.title,fontWeight=FontWeight.Bold)},supporting={Text("${item.documentType} · ${item.fileName}")},leading={Icon(Icons.Outlined.Description,null,tint=OrbitViolet)},trailing={OrbitStatusBadge(item.verificationStatus,orbitStatusColor(item.verificationStatus))})};"ASSETS"->items(data.assets,key={it.id}){item->OrbitListItem(headline={Text(item.name,fontWeight=FontWeight.Bold)},supporting={Text("${item.category} · ${item.serialNumber}\n${item.condition}")},leading={Icon(Icons.Outlined.Devices,null,tint=OrbitCyan)},trailing={OrbitStatusBadge(item.status,orbitStatusColor(item.status))})};else->items(data.goals,key={it.id}){item->OrbitListItem(headline={Text(item.title,fontWeight=FontWeight.Bold)},supporting={Text("${item.category} · ${item.progress.toInt()}% · due ${item.targetDate.take(10)}")},leading={Icon(Icons.Outlined.TrackChanges,null,tint=OrbitRose)},trailing={OrbitStatusBadge(item.status,orbitStatusColor(item.status))})}}}}}
}

@Composable
fun EmployeeHubScreen(back:()->Unit,vm:MobileWorkspaceViewModel=hiltViewModel()){
    val state by vm.state.collectAsState();val opened by vm.opened.collectAsState();val context=LocalContext.current;var tab by remember{mutableStateOf("DOCUMENTS")};var showRequest by remember{mutableStateOf(false)}
    LaunchedEffect(opened){opened?.let{document->runCatching{context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(document.uri)).apply{setDataAndType(Uri.parse(document.uri),document.mimeType);addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)})};vm.consumeOpened()}}
    Page("MY WORKSPACE","Employee self service","Documents, assets, goals, reviews and requests",action={Row{OrbitIconButton(Icons.AutoMirrored.Outlined.ArrowBack,"Back",back);Spacer(Modifier.width(6.dp));OrbitIconButton(Icons.Outlined.Add,"New request"){showRequest=true}}}){
        LazyRow(horizontalArrangement=Arrangement.spacedBy(7.dp)){items(listOf("DOCUMENTS","ASSETS","GOALS","REVIEWS","REQUESTS")){value->FilterChip(selected=tab==value,onClick={tab=value},label={Text(value)})}}
        Spacer(Modifier.height(10.dp));StateBody(state,vm::refresh){data->LazyColumn(verticalArrangement=Arrangement.spacedBy(9.dp),contentPadding=PaddingValues(bottom=20.dp)){when(tab){
                "DOCUMENTS"->items(data.documents,key={it.id}){item->OrbitListItem(headline={Text(item.title,fontWeight=FontWeight.Bold)},supporting={Text("${item.documentType} · ${item.fileName}")},leading={Icon(Icons.Outlined.Description,null,tint=OrbitViolet)},trailing={OrbitStatusBadge(item.verificationStatus,orbitStatusColor(item.verificationStatus))},onClick={vm.openDocument(item.id)})}
            "ASSETS"->items(data.assets,key={it.id}){item->OrbitListItem(headline={Text(item.name,fontWeight=FontWeight.Bold)},supporting={Text("${item.category} · ${item.serialNumber}\n${item.condition}")},leading={Icon(Icons.Outlined.Devices,null,tint=OrbitCyan)},trailing={OrbitStatusBadge(item.status,orbitStatusColor(item.status))})}
            "GOALS"->items(data.goals,key={it.id}){item->OrbitListItem(headline={Text(item.title,fontWeight=FontWeight.Bold)},supporting={Text("${item.category} · ${item.progress.toInt()}% · due ${item.targetDate.take(10)}")},leading={Icon(Icons.Outlined.TrackChanges,null,tint=OrbitRose)},trailing={OrbitStatusBadge(item.status,orbitStatusColor(item.status))})}
            "REVIEWS"->items(data.reviews,key={it.id}){item->OrbitListItem(headline={Text(item.cycle.name,fontWeight=FontWeight.Bold)},supporting={Text("Overall ${item.overallRating?:"—"} · Goals ${item.goalRating?:"—"} · Skills ${item.competencyRating?:"—"}")},leading={Icon(Icons.Outlined.StarRate,null,tint=OrbitAmber)},trailing={OrbitStatusBadge(item.status,orbitStatusColor(item.status))})}
            else->items(data.serviceRequests,key={it.id}){item->OrbitListItem(headline={Text(item.title,fontWeight=FontWeight.Bold)},supporting={Text("${item.type.replace('_',' ')} · ${item.reason}")},leading={Icon(Icons.Outlined.RequestPage,null,tint=OrbitMint)},trailing={OrbitStatusBadge(item.status,orbitStatusColor(item.status))})}
        }}}
    }
    if(showRequest)ServiceRequestDialog({showRequest=false}){vm.request(it);showRequest=false}
}

@Composable private fun ServiceRequestDialog(dismiss:()->Unit,submit:(CreateServiceRequest)->Unit){var type by remember{mutableStateOf("DOCUMENT_REQUEST")};var title by remember{mutableStateOf("")};var reason by remember{mutableStateOf("")};var amount by remember{mutableStateOf("")};AlertDialog(onDismissRequest=dismiss,title={Text("New employee request")},text={Column(verticalArrangement=Arrangement.spacedBy(8.dp)){LazyRow(horizontalArrangement=Arrangement.spacedBy(6.dp)){items(listOf("DOCUMENT_REQUEST","SALARY_CERTIFICATE","ADVANCE")){value->FilterChip(selected=type==value,onClick={type=value},label={Text(value.replace('_',' '))})}};OutlinedTextField(title,{title=it},label={Text("Title")});OutlinedTextField(reason,{reason=it},label={Text("Reason")},minLines=2);if(type=="ADVANCE")OutlinedTextField(amount,{amount=it.filter{c->c.isDigit()||c=='.'}},label={Text("Amount")})}},confirmButton={Button(onClick={submit(CreateServiceRequest(type,title,reason,amount.toDoubleOrNull()))},enabled=title.length>=3&&reason.length>=3&&(type!="ADVANCE"||(amount.toDoubleOrNull()?:0.0)>0)){Text("Submit")}},dismissButton={TextButton(onClick=dismiss){Text("Cancel")}})}

@Composable
fun EmployeeScreen(back: () -> Unit, canManage: Boolean, vm: EmployeeViewModel = hiltViewModel()) {
    val state by vm.state.collectAsState()
    val organization by vm.organization.collectAsState()
    val onboarding by vm.onboarding.collectAsState()
    val mutationError by vm.mutationError.collectAsState()
    var search by remember { mutableStateOf("") }
    var showOnboarding by remember { mutableStateOf(false) }
    var selectedEmployee by remember { mutableStateOf<EmployeeDto?>(null) }
    LaunchedEffect(onboarding.data?.employee?.id) { if (onboarding.data != null) showOnboarding = false }
    Page("PEOPLE", "Employee directory", "Your connected workforce", action = { Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { OrbitIconButton(Icons.AutoMirrored.Outlined.ArrowBack, "Back", back); if (canManage) OrbitIconButton(Icons.Outlined.PersonAdd, "Onboard employee") { vm.clearOnboardingResult(); showOnboarding = true } } }) {
        onboarding.data?.let { result ->
            Surface(shape = RoundedCornerShape(16.dp), color = OrbitMint.copy(alpha = .1f)) {
                Text("${result.employee.firstName} was onboarded. Activation email: ${result.emailDelivery.status.lowercase()}. HR must enroll the approved face on the web before mobile attendance.", Modifier.fillMaxWidth().padding(13.dp), style = MaterialTheme.typography.bodySmall, color = Color(0xFF075D4A))
            }
            Spacer(Modifier.height(10.dp))
        }
        mutationError?.let { Text(it, color = OrbitRose, style = MaterialTheme.typography.bodySmall); Spacer(Modifier.height(8.dp)) }
        OutlinedTextField(search, { search = it; vm.search(it.takeIf(String::isNotBlank)) }, Modifier.fillMaxWidth(), label = { Text("Search people") }, leadingIcon = { Icon(Icons.Outlined.Search, null) }, shape = RoundedCornerShape(17.dp), singleLine = true)
        Spacer(Modifier.height(12.dp))
        StateBody(state, { vm.search(search) }) { employees -> LazyColumn(verticalArrangement = Arrangement.spacedBy(9.dp), contentPadding = PaddingValues(bottom = 20.dp)) {
            items(employees, key = { it.id }) { employee -> OrbitListItem(
                headline = { Text("${employee.firstName} ${employee.lastName}", fontWeight = FontWeight.Bold) },
                supporting = { Text("${employee.employeeCode} · ${employee.designation?.title ?: "No designation"}") },
                leading = { Box(Modifier.size(42.dp).background(OrbitViolet.copy(alpha = .1f), CircleShape), contentAlignment = Alignment.Center) { Text(employee.firstName.firstOrNull()?.toString().orEmpty() + employee.lastName.firstOrNull()?.toString().orEmpty(), color = OrbitViolet, fontWeight = FontWeight.Bold) } },
                trailing = { OrbitStatusBadge(employee.status, orbitStatusColor(employee.status)) },
                onClick = if (canManage) ({ selectedEmployee = employee }) else null,
            ) }
        } }
    }
    if (showOnboarding) OnboardWizardDialog(
        organization = organization,
        onboarding = onboarding,
        dismiss = { showOnboarding = false },
        retryOrganization = vm::loadOrganization,
    ) { vm.onboardStaged(it) }
    selectedEmployee?.let { employee ->
        EmployeeEditDialog(
            employee = employee,
            organization = organization,
            dismiss = { selectedEmployee = null },
            save = { vm.update(employee.id, it); selectedEmployee = null },
            lifecycle = { vm.lifecycle(employee.id, it); selectedEmployee = null },
            delete = { vm.delete(employee.id); selectedEmployee = null },
        )
    }
}

@Composable
private fun EmployeeEditDialog(employee:EmployeeDto,organization:LoadState<OrganizationOptions>,dismiss:()->Unit,save:(UpdateEmployeeRequest)->Unit,lifecycle:(EmployeeLifecycleRequest)->Unit,delete:()->Unit){
    var code by remember{mutableStateOf(employee.employeeCode)};var first by remember{mutableStateOf(employee.firstName)};var last by remember{mutableStateOf(employee.lastName)}
    var email by remember{mutableStateOf(employee.email)};var phone by remember{mutableStateOf(employee.phone.orEmpty())};var location by remember{mutableStateOf(employee.workLocation.orEmpty())}
    var gpsTrackingEnabled by remember{mutableStateOf(employee.workdayGpsTrackingEnabled)}
    var joining by remember{mutableStateOf(employee.dateOfJoining?.take(10)?:LocalDate.now().toString())};var employmentType by remember{mutableStateOf(employee.employmentType)}
    var departmentId by remember{mutableStateOf(employee.departmentId?:employee.department?.id.orEmpty())};var designationId by remember{mutableStateOf(employee.designationId?:employee.designation?.id.orEmpty())}
    var status by remember{mutableStateOf(employee.status)};var lastDay by remember{mutableStateOf("")};var deleteConfirm by remember{mutableStateOf(false)}
    val departments=organization.data?.departments.orEmpty();val designations=organization.data?.designations.orEmpty().filter{it.departmentId==departmentId}
    AlertDialog(onDismissRequest=dismiss,title={Text("Edit complete employee")},text={
        LazyColumn(Modifier.heightIn(max=560.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
            item{Text("Profile and employment",fontWeight=FontWeight.Bold)}
            item{OutlinedTextField(code,{code=it},Modifier.fillMaxWidth(),label={Text("Employee ID")},singleLine=true)}
            item{OutlinedTextField(first,{first=it},Modifier.fillMaxWidth(),label={Text("First name")},singleLine=true)}
            item{OutlinedTextField(last,{last=it},Modifier.fillMaxWidth(),label={Text("Last name")},singleLine=true)}
            item{OutlinedTextField(email,{email=it},Modifier.fillMaxWidth(),label={Text("Work email")},singleLine=true)}
            item{OutlinedTextField(phone,{phone=it},Modifier.fillMaxWidth(),label={Text("Phone")},singleLine=true)}
            item{OutlinedTextField(location,{location=it},Modifier.fillMaxWidth(),label={Text("Work location")},singleLine=true)}
            item{Surface(shape=RoundedCornerShape(16.dp),color=OrbitViolet.copy(alpha=.08f)){Row(Modifier.fillMaxWidth().padding(13.dp),verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text("Workday GPS route",fontWeight=FontWeight.Bold);Text("Only from clock-in until clock-out",style=MaterialTheme.typography.bodySmall,color=OrbitMuted)};Switch(checked=gpsTrackingEnabled,onCheckedChange={gpsTrackingEnabled=it})}}}
            item{OutlinedTextField(joining,{joining=it},Modifier.fillMaxWidth(),label={Text("Joining date YYYY-MM-DD")},singleLine=true)}
            item{Text("Employment type",style=MaterialTheme.typography.labelMedium);LazyRow(horizontalArrangement=Arrangement.spacedBy(6.dp)){items(listOf("FULL_TIME","PART_TIME","CONTRACT","INTERN","CONSULTANT")){value->FilterChip(selected=employmentType==value,onClick={employmentType=value},label={Text(value.replace('_',' '))})}}}
            item{Text("Department",style=MaterialTheme.typography.labelMedium);LazyRow(horizontalArrangement=Arrangement.spacedBy(6.dp)){items(departments,key={it.id}){value->FilterChip(selected=departmentId==value.id,onClick={departmentId=value.id;designationId=""},label={Text(value.name)})}}}
            item{Text("Designation",style=MaterialTheme.typography.labelMedium);LazyRow(horizontalArrangement=Arrangement.spacedBy(6.dp)){items(designations,key={it.id}){value->FilterChip(selected=designationId==value.id,onClick={designationId=value.id},label={Text(value.title)})}}}
            item{Text("Lifecycle status",style=MaterialTheme.typography.labelMedium);LazyRow(horizontalArrangement=Arrangement.spacedBy(6.dp)){items(listOf("ACTIVE","ON_PROBATION","ON_LEAVE","RESIGNED","TERMINATED")){value->FilterChip(selected=status==value,onClick={status=value},label={Text(value.replace('_',' '))})}}}
            if(status=="RESIGNED"||status=="TERMINATED")item{OutlinedTextField(lastDay,{lastDay=it},Modifier.fillMaxWidth(),label={Text("Last working day YYYY-MM-DD")},singleLine=true)}
            item{OutlinedButton(onClick={lifecycle(EmployeeLifecycleRequest(status,lastWorkingDay=lastDay.takeIf{it.isNotBlank()}))},enabled=status!=employee.status&&(status!="RESIGNED"&&status!="TERMINATED"||runCatching{LocalDate.parse(lastDay)}.isSuccess)){Text("Update lifecycle")}}
            item{OutlinedButton(onClick={if(deleteConfirm)delete() else deleteConfirm=true},colors=ButtonDefaults.outlinedButtonColors(contentColor=OrbitRose)){Text(if(deleteConfirm)"Tap again to permanently delete" else "Delete employee")}}
        }
    },confirmButton={Button(onClick={save(UpdateEmployeeRequest(code.trim(),first.trim(),last.trim(),email.trim(),phone.trim().takeIf{it.isNotBlank()},departmentId,designationId,dateOfJoining=joining,employmentType=employmentType,workLocation=location.trim().takeIf{it.isNotBlank()},workdayGpsTrackingEnabled=gpsTrackingEnabled))},enabled=code.length>=2&&first.isNotBlank()&&last.isNotBlank()&&email.contains('@')&&departmentId.isNotBlank()&&designationId.isNotBlank()&&runCatching{LocalDate.parse(joining)}.isSuccess){Text("Save changes")}},dismissButton={TextButton(onClick=dismiss){Text("Cancel")}})
}

/*
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LegacyOnboardWizardDialog(
    organization: LoadState<OrganizationOptions>,
    onboarding: LoadState<OnboardingDto>,
    dismiss: () -> Unit,
    retryOrganization: () -> Unit,
    submit: (MobileOnboardingRequest) -> Unit,
) {
    var step by remember { mutableIntStateOf(0) }
    var code by remember { mutableStateOf("") }; var first by remember { mutableStateOf("") }; var last by remember { mutableStateOf("") }
    var workEmail by remember { mutableStateOf("") }; var personalEmail by remember { mutableStateOf("") }; var mobile by remember { mutableStateOf("") }
    var dob by remember { mutableStateOf("") }; var gender by remember { mutableStateOf("") }; var address by remember { mutableStateOf("") }
    var city by remember { mutableStateOf("") }; var region by remember { mutableStateOf("") }; var pin by remember { mutableStateOf("") }
    var emergencyName by remember { mutableStateOf("") }; var emergencyPhone by remember { mutableStateOf("") }; var emergencyRelation by remember { mutableStateOf("") }
    var departmentId by remember { mutableStateOf("") }; var designationId by remember { mutableStateOf("") }; var structureId by remember { mutableStateOf("") }
    var annualCtc by remember { mutableStateOf("") }; var departmentExpanded by remember { mutableStateOf(false) }; var designationExpanded by remember { mutableStateOf(false) }; var salaryExpanded by remember { mutableStateOf(false) }
    val departments=organization.data?.departments.orEmpty();val designations=organization.data?.designations.orEmpty();val structures=organization.data?.salaryStructures.orEmpty()
    val availableDesignations=designations.filter{it.departmentId==departmentId}
    LaunchedEffect(departments,structures){if(departmentId.isBlank()&&departments.size==1)departmentId=departments.first().id;if(structureId.isBlank()&&structures.size==1)structureId=structures.first().id}
    LaunchedEffect(departmentId){if(availableDesignations.none{it.id==designationId})designationId="";if(availableDesignations.size==1)designationId=availableDesignations.first().id}
    val personalReady=first.isNotBlank()&&last.isNotBlank()&&personalEmail.contains('@')&&mobile.length>=7&&dob.isNotBlank()&&gender.isNotBlank()&&address.length>=5&&city.length>=2&&region.length>=2&&pin.length>=3&&emergencyName.length>=2&&emergencyPhone.length>=7&&emergencyRelation.length>=2
    val employmentReady=code.length>=2&&workEmail.contains('@')&&departmentId.isNotBlank()&&designationId.isNotBlank()&&structureId.isNotBlank()&&(annualCtc.toDoubleOrNull()?:0.0)>0
    AlertDialog(onDismissRequest=dismiss,shape=RoundedCornerShape(28.dp),icon={Icon(Icons.Outlined.PersonAdd,null,tint=OrbitViolet)},title={Column{Text("Employee onboarding");Text("Step ${step+1} of 3",style=MaterialTheme.typography.labelSmall,color=OrbitMuted)}},text={
        LazyColumn(Modifier.heightIn(max=520.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            if(step==0){item{Text("Personal details",fontWeight=FontWeight.Bold)};item{OutlinedTextField(first,{first=it},Modifier.fillMaxWidth(),label={Text("First name")})};item{OutlinedTextField(last,{last=it},Modifier.fillMaxWidth(),label={Text("Last name")})};item{OutlinedTextField(gender,{gender=it},Modifier.fillMaxWidth(),label={Text("Gender")})};item{OutlinedTextField(dob,{dob=it},Modifier.fillMaxWidth(),label={Text("Date of birth (YYYY-MM-DD)")})};item{OutlinedTextField(personalEmail,{personalEmail=it},Modifier.fillMaxWidth(),label={Text("Personal email")})};item{OutlinedTextField(mobile,{mobile=it},Modifier.fillMaxWidth(),label={Text("Mobile number")})};item{OutlinedTextField(address,{address=it},Modifier.fillMaxWidth(),label={Text("Current/permanent address")})};item{OutlinedTextField(city,{city=it},Modifier.fillMaxWidth(),label={Text("City")})};item{OutlinedTextField(region,{region=it},Modifier.fillMaxWidth(),label={Text("State")})};item{OutlinedTextField(pin,{pin=it},Modifier.fillMaxWidth(),label={Text("PIN code")})};item{OutlinedTextField(emergencyName,{emergencyName=it},Modifier.fillMaxWidth(),label={Text("Emergency contact")})};item{OutlinedTextField(emergencyPhone,{emergencyPhone=it},Modifier.fillMaxWidth(),label={Text("Emergency phone")})};item{OutlinedTextField(emergencyRelation,{emergencyRelation=it},Modifier.fillMaxWidth(),label={Text("Relationship")})}}
            if(step==1){item{Text("Employment and salary",fontWeight=FontWeight.Bold)};item{OutlinedTextField(code,{code=it},Modifier.fillMaxWidth(),label={Text("Employee ID")})};item{OutlinedTextField(workEmail,{workEmail=it},Modifier.fillMaxWidth(),label={Text("Work email")})};item{ExposedDropdownMenuBox(departmentExpanded,{departmentExpanded=it}){OutlinedTextField(departments.firstOrNull{it.id==departmentId}?.name.orEmpty(),{},readOnly=true,label={Text("Department")},trailingIcon={ExposedDropdownMenuDefaults.TrailingIcon(departmentExpanded)},modifier=Modifier.menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable).fillMaxWidth());ExposedDropdownMenu(departmentExpanded,{departmentExpanded=false}){departments.forEach{d->DropdownMenuItem({Text(d.name)},{departmentId=d.id;departmentExpanded=false})}}}};item{ExposedDropdownMenuBox(designationExpanded,{designationExpanded=it}){OutlinedTextField(availableDesignations.firstOrNull{it.id==designationId}?.title.orEmpty(),{},readOnly=true,label={Text("Designation")},trailingIcon={ExposedDropdownMenuDefaults.TrailingIcon(designationExpanded)},modifier=Modifier.menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable).fillMaxWidth());ExposedDropdownMenu(designationExpanded,{designationExpanded=false}){availableDesignations.forEach{d->DropdownMenuItem({Text(d.title)},{designationId=d.id;designationExpanded=false})}}}};item{ExposedDropdownMenuBox(salaryExpanded,{salaryExpanded=it}){OutlinedTextField(structures.firstOrNull{it.id==structureId}?.name.orEmpty(),{},readOnly=true,label={Text("Salary structure")},trailingIcon={ExposedDropdownMenuDefaults.TrailingIcon(salaryExpanded)},modifier=Modifier.menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable).fillMaxWidth());ExposedDropdownMenu(salaryExpanded,{salaryExpanded=false}){structures.forEach{s->DropdownMenuItem({Text(s.name)},{structureId=s.id;salaryExpanded=false})}}}};item{OutlinedTextField(annualCtc,{annualCtc=it.filter{c->c.isDigit()||c=='.'}},Modifier.fillMaxWidth(),label={Text("Annual CTC")})}}
            if(step==2){item{Text("Review and invite",fontWeight=FontWeight.Bold)};item{Text("$first $last\n$code · $workEmail\n${departments.firstOrNull{it.id==departmentId}?.name} · ${availableDesignations.firstOrNull{it.id==designationId}?.title}\nAnnual CTC ₹$annualCtc",color=OrbitInk)};item{Surface(shape=RoundedCornerShape(14.dp),color=OrbitMint.copy(alpha=.1f)){Text("The employee is created atomically. A one-time activation link is emailed; no password is sent.",Modifier.padding(12.dp),style=MaterialTheme.typography.bodySmall)}}}
            organization.error?.let{item{Row(verticalAlignment=Alignment.CenterVertically){Text(it,Modifier.weight(1f),color=OrbitRose);TextButton(onClick=retryOrganization){Text("Retry")}}}};onboarding.error?.let{item{Text(it,color=OrbitRose)}}
        }
    },confirmButton={Button(enabled=!onboarding.loading&&when(step){0->personalReady;1->employmentReady;else->true},onClick={if(step<2)step++ else submit(MobileOnboardingRequest(PersonalOnboardingSection(firstName=first,lastName=last,gender=gender,dateOfBirth=dob,personalEmail=personalEmail,mobileNumber=mobile,currentAddress=address,permanentAddress=address,city=city,state=region,pinCode=pin,emergencyContactName=emergencyName,emergencyContactNumber=emergencyPhone,emergencyContactRelationship=emergencyRelation),SalaryOnboardingSection(structureId,annualCtc.toDouble(),LocalDate.now().toString()),additional=AdditionalOnboardingSection(code,workEmail,departmentId,designationId,dateOfJoining=LocalDate.now().toString())))} ){Text(if(onboarding.loading)"Creating…" else if(step<2)"Continue" else "Create & invite")}},dismissButton={TextButton(onClick={if(step>0)step-- else dismiss()}){Text(if(step>0)"Back" else "Cancel")}})
}

*/
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun OnboardDialog(
    organization: LoadState<OrganizationOptions>,
    onboarding: LoadState<OnboardingDto>,
    dismiss: () -> Unit,
    retryOrganization: () -> Unit,
    submit: (OnboardEmployeeRequest) -> Unit,
) {
    var code by remember { mutableStateOf("") }
    var first by remember { mutableStateOf("") }
    var last by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var departmentId by remember { mutableStateOf("") }
    var designationId by remember { mutableStateOf("") }
    var departmentExpanded by remember { mutableStateOf(false) }
    var designationExpanded by remember { mutableStateOf(false) }
    val departments = organization.data?.departments.orEmpty()
    val designations = organization.data?.designations.orEmpty()
    val selectedDepartment = departments.firstOrNull { it.id == departmentId }
    val availableDesignations = designations.filter { it.departmentId == departmentId }
    val selectedDesignation = availableDesignations.firstOrNull { it.id == designationId }

    LaunchedEffect(departments) {
        if (departmentId.isBlank() && departments.size == 1) departmentId = departments.first().id
    }
    LaunchedEffect(departmentId, designations) {
        if (availableDesignations.none { it.id == designationId }) designationId = ""
        if (designationId.isBlank() && availableDesignations.size == 1) designationId = availableDesignations.first().id
    }

    AlertDialog(onDismissRequest = dismiss, shape = RoundedCornerShape(28.dp), icon = { Icon(Icons.Outlined.PersonAdd, null, tint = OrbitViolet) }, title = { Text("Onboard employee") }, text = {
        Column(Modifier.heightIn(max = 520.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            OutlinedTextField(code, { code = it }, label = { Text("Employee code") })
            OutlinedTextField(first, { first = it }, label = { Text("First name") })
            OutlinedTextField(last, { last = it }, label = { Text("Last name") })
            OutlinedTextField(email, { email = it }, label = { Text("Work email") })

            ExposedDropdownMenuBox(
                expanded = departmentExpanded,
                onExpandedChange = { if (!organization.loading && departments.isNotEmpty()) departmentExpanded = it },
            ) {
                OutlinedTextField(
                    value = selectedDepartment?.name.orEmpty(),
                    onValueChange = {},
                    readOnly = true,
                    enabled = !organization.loading && departments.isNotEmpty(),
                    label = { Text(if (organization.loading) "Loading departments…" else "Department") },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(departmentExpanded) },
                    modifier = Modifier.menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
                )
                ExposedDropdownMenu(expanded = departmentExpanded, onDismissRequest = { departmentExpanded = false }) {
                    departments.forEach { department ->
                        DropdownMenuItem(
                            text = { Text("${department.name} (${department.code})") },
                            onClick = {
                                departmentId = department.id
                                designationId = ""
                                departmentExpanded = false
                            },
                        )
                    }
                }
            }

            ExposedDropdownMenuBox(
                expanded = designationExpanded,
                onExpandedChange = { if (departmentId.isNotBlank() && availableDesignations.isNotEmpty()) designationExpanded = it },
            ) {
                OutlinedTextField(
                    value = selectedDesignation?.title.orEmpty(),
                    onValueChange = {},
                    readOnly = true,
                    enabled = departmentId.isNotBlank() && availableDesignations.isNotEmpty(),
                    label = { Text(if (departmentId.isBlank()) "Select department first" else "Designation") },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(designationExpanded) },
                    modifier = Modifier.menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
                )
                ExposedDropdownMenu(expanded = designationExpanded, onDismissRequest = { designationExpanded = false }) {
                    availableDesignations.forEach { designation ->
                        DropdownMenuItem(
                            text = { Text(designation.title) },
                            onClick = {
                                designationId = designation.id
                                designationExpanded = false
                            },
                        )
                    }
                }
            }

            organization.error?.let { error ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(error, Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = OrbitRose)
                    TextButton(onClick = retryOrganization) { Text("Retry") }
                }
            }
            onboarding.error?.let { error ->
                Text(error, style = MaterialTheme.typography.bodySmall, color = OrbitRose)
            }
            if (!organization.loading && departments.isEmpty() && organization.error == null) {
                Text("Create at least one department and designation before onboarding an employee.", style = MaterialTheme.typography.bodySmall, color = OrbitRose)
            }
            Text("OrbitHR creates the profile first, then securely delivers the activation email.", style = MaterialTheme.typography.bodySmall, color = OrbitMuted)
        }
    }, confirmButton = { Button(onClick = { submit(OnboardEmployeeRequest(code.trim(), first.trim(), last.trim(), email.trim(), departmentId, designationId, LocalDate.now().toString())) }, enabled = !onboarding.loading && code.trim().length >= 2 && first.isNotBlank() && last.isNotBlank() && email.contains('@') && departmentId.isNotBlank() && designationId.isNotBlank()) { Text(if (onboarding.loading) "Onboarding..." else "Onboard") } }, dismissButton = { TextButton(onClick = dismiss, enabled = !onboarding.loading) { Text("Cancel") } })
}

@Composable
fun EmptyState(icon: ImageVector, title: String, message: String) {
    OrbitGlassCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(7.dp)) {
            Box(Modifier.size(52.dp).background(OrbitViolet.copy(alpha = .09f), CircleShape), contentAlignment = Alignment.Center) { Icon(icon, null, tint = OrbitViolet) }
            Text(title, style = MaterialTheme.typography.titleMedium, color = OrbitInk)
            Text(message, style = MaterialTheme.typography.bodySmall, color = OrbitMuted)
        }
    }
}
