package com.xpresecom.mobile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import kotlinx.coroutines.launch

// The XpresEcom shopping app, shared by Android and iOS: browse and search the catalogue, see a product in each
// colour, sign in or create an account, and keep a bag. Colours follow design/tokens.json.

private val Ink = Color(0xFF1C1512)
private val Accent = Color(0xFF5B4BDB)
private val Paper = Color(0xFFF7F3EE)
private val Card = Color(0xFFF1EAE0)
private val Sale = Color(0xFFB4233C)

sealed interface Screen {
    data object Shop : Screen
    data class Detail(val product: Product) : Screen
    data class SignIn(val then: Screen?) : Screen
    data object Bag : Screen
}

/** Navigation state; platforms call [back] for the system back gesture. */
class AppState(val api: XpresApi) {
    val stack = mutableStateListOf<Screen>(Screen.Shop)
    val current: Screen get() = stack.last()
    fun open(s: Screen) { stack.add(s) }
    fun replace(s: Screen) { stack[stack.lastIndex] = s }
    /** Returns false when there is nowhere to go back to (the platform then closes the app). */
    fun back(): Boolean = if (stack.size > 1) { stack.removeAt(stack.lastIndex); true } else false
}

@Composable
fun App(state: AppState) {
    MaterialTheme(colorScheme = lightColorScheme(primary = Ink, secondary = Accent, background = Paper, surface = Paper)) {
        val snackbar = remember { SnackbarHostState() }
        Scaffold(snackbarHost = { SnackbarHost(snackbar) }, containerColor = Paper) { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                when (val s = state.current) {
                    Screen.Shop -> ShopScreen(state)
                    is Screen.Detail -> DetailScreen(state, s.product, snackbar)
                    is Screen.SignIn -> SignInScreen(state, s.then)
                    Screen.Bag -> BagScreen(state, snackbar)
                }
            }
        }
    }
}

@Composable
private fun TopBar(title: String, onBack: (() -> Unit)?, actions: @Composable () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        if (onBack != null) TextButton(onClick = onBack) { Text("‹ Back", color = Ink) } else Spacer(Modifier.width(8.dp))
        Text(title, Modifier.weight(1f), fontFamily = FontFamily.Serif, fontSize = 22.sp, fontWeight = FontWeight.SemiBold, color = Ink, maxLines = 1)
        actions()
    }
}

@Composable
private fun ShopScreen(state: AppState) {
    val departments = listOf("All", "Women", "Men", "Kids")
    var department by remember { mutableStateOf("All") }
    var query by remember { mutableStateOf("") }
    var products by remember { mutableStateOf<List<Product>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableStateOf(0) }

    LaunchedEffect(department, query, reload) {
        error = null
        products = try {
            state.api.products(department.takeIf { it != "All" }, query)
        } catch (e: ApiException) {
            error = e.message
            emptyList()
        }
    }

    Column(Modifier.fillMaxSize()) {
        TopBar("XpresEcom", onBack = null) {
            TextButton(onClick = { state.open(if (state.api.signedIn) Screen.Bag else Screen.SignIn(Screen.Bag)) }) { Text("Bag", color = Ink) }
        }
        OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            placeholder = { Text("Search dresses, brands, kurtas") }, singleLine = true, shape = RoundedCornerShape(24.dp))
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            departments.forEach { d -> FilterChip(selected = d == department, onClick = { department = d }, label = { Text(d) }) }
        }
        when {
            products == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Accent) }
            error != null -> Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                Text(error!!, color = Ink)
                Spacer(Modifier.height(12.dp))
                OutlinedButton(onClick = { reload++ }) { Text("Try again") }
            }
            products!!.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("Nothing matches yet.", color = Ink) }
            else -> LazyVerticalGrid(GridCells.Adaptive(160.dp), contentPadding = PaddingValues(12.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                items(products!!, key = { it.id }) { p -> ProductCard(state, p) { state.open(Screen.Detail(p)) } }
            }
        }
    }
}

@Composable
private fun ProductCard(state: AppState, p: Product, onClick: () -> Unit) {
    Column(Modifier.clickable(onClick = onClick).semantics { contentDescription = "${p.brand} ${p.name}, ${formatInr(p.price)}" }) {
        ProductPhoto(state, p.imageFor(null), Modifier.fillMaxWidth().aspectRatio(0.8f))
        Spacer(Modifier.height(6.dp))
        Text(p.brand.uppercase(), fontSize = 11.sp, letterSpacing = 1.sp, color = Color(0xFF7A6A5E))
        Text(p.name, fontSize = 14.sp, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Price(p)
    }
}

@Composable
private fun ProductPhoto(state: AppState, image: ProductImage?, modifier: Modifier) {
    Box(modifier.clip(RoundedCornerShape(14.dp)).background(Card), contentAlignment = Alignment.Center) {
        if (image != null) AsyncImage(model = state.api.assetUrl(image.url), contentDescription = null, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize().padding(8.dp))
    }
}

@Composable
private fun Price(p: Product) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(formatInr(p.price), fontWeight = FontWeight.SemiBold, color = Ink)
        if (p.discountPercent > 0) {
            Text(formatInr(p.mrp), fontSize = 12.sp, color = Color(0xFF8C7F75), textDecoration = TextDecoration.LineThrough)
            Text("${p.discountPercent}% off", fontSize = 12.sp, color = Sale)
        }
    }
}

@Composable
private fun DetailScreen(state: AppState, p: Product, snackbar: SnackbarHostState) {
    var colour by remember(p.id) { mutableStateOf(p.colours.firstOrNull()?.name) }
    var size by remember(p.id) { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Column(Modifier.fillMaxSize()) {
        TopBar(p.brand, onBack = { state.back() })
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
            ProductPhoto(state, p.imageFor(colour), Modifier.fillMaxWidth().aspectRatio(0.8f))
            Spacer(Modifier.height(12.dp))
            Text(p.name, fontFamily = FontFamily.Serif, fontSize = 24.sp, color = Ink)
            Price(p)
            p.rating?.let { Text("★ ${((it.average * 10).toInt() / 10.0)} · ${it.count} reviews", fontSize = 13.sp, color = Color(0xFF7A6A5E)) }
            Spacer(Modifier.height(16.dp))
            Text("Colour: ${colour ?: "—"}", fontWeight = FontWeight.Medium, color = Ink)
            Row(Modifier.padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                p.colours.forEach { c ->
                    Box(Modifier.size(34.dp).clip(CircleShape).background(parseHex(c.hex))
                        .border(if (c.name == colour) 3.dp else 1.dp, if (c.name == colour) Accent else Color(0x33000000), CircleShape)
                        .clickable { colour = c.name }
                        .semantics { contentDescription = c.name })
                }
            }
            Text("Size", fontWeight = FontWeight.Medium, color = Ink)
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                p.sizes.forEach { s -> FilterChip(selected = s == size, onClick = { size = s }, label = { Text(s) }) }
            }
            p.description?.let { Text(it, color = Color(0xFF4A3F38), modifier = Modifier.padding(vertical = 8.dp)) }
            Spacer(Modifier.height(80.dp))
        }
        Surface(shadowElevation = 8.dp, color = Paper) {
            Button(
                onClick = {
                    val c = colour
                    val s = size
                    if (s == null || c == null) {
                        scope.launch { snackbar.showSnackbar("Choose a size first.") }
                        return@Button
                    }
                    if (!state.api.signedIn) {
                        state.open(Screen.SignIn(null))
                        return@Button
                    }
                    busy = true
                    scope.launch {
                        try {
                            val bag = state.api.addToBag(AddToBag(p.id, c, s))
                            snackbar.showSnackbar("Added to bag · ${bag.itemCount} item${if (bag.itemCount == 1) "" else "s"}")
                        } catch (e: ApiException) {
                            if (e.status == 401) state.open(Screen.SignIn(null)) else snackbar.showSnackbar(e.message ?: "Couldn't add it.")
                        } finally {
                            busy = false
                        }
                    }
                },
                enabled = !busy,
                modifier = Modifier.fillMaxWidth().padding(16.dp).height(52.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Ink),
            ) { Text(if (busy) "Adding…" else "Add to bag · ${formatInr(p.price)}") }
        }
    }
}

@Composable
private fun SignInScreen(state: AppState, then: Screen?) {
    var register by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Column(Modifier.fillMaxSize()) {
        TopBar(if (register) "Create account" else "Sign in", onBack = { state.back() })
        Column(Modifier.padding(16.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (register) OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("Full name") }, singleLine = true)
            OutlinedTextField(email, { email = it }, Modifier.fillMaxWidth(), label = { Text("Email") }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
            OutlinedTextField(password, { password = it }, Modifier.fillMaxWidth(), label = { Text("Password") }, singleLine = true,
                visualTransformation = PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                supportingText = if (register) ({ Text("10 to 128 characters.") }) else null)
            error?.let { Text(it, color = Sale) }
            Button(
                onClick = {
                    busy = true
                    error = null
                    scope.launch {
                        try {
                            if (register) state.api.register(name, email, password) else state.api.signIn(email, password)
                            if (then != null) state.replace(then) else state.back()
                        } catch (e: ApiException) {
                            error = e.message
                        } finally {
                            busy = false
                        }
                    }
                },
                enabled = !busy && email.isNotBlank() && password.isNotBlank() && (!register || name.isNotBlank()),
                modifier = Modifier.fillMaxWidth().height(52.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Ink),
            ) { Text(if (busy) "Please wait…" else if (register) "Create account" else "Sign in") }
            TextButton(onClick = { register = !register; error = null }, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                Text(if (register) "I already have an account" else "New here? Create an account", color = Accent)
            }
        }
    }
}

@Composable
private fun BagScreen(state: AppState, snackbar: SnackbarHostState) {
    var bag by remember { mutableStateOf<Bag?>(null) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        bag = try { state.api.bag() } catch (e: ApiException) {
            if (e.status == 401) state.replace(Screen.SignIn(Screen.Bag)) else snackbar.showSnackbar(e.message ?: "Couldn't load your bag.")
            Bag()
        }
    }
    Column(Modifier.fillMaxSize()) {
        TopBar("Your bag", onBack = { state.back() }) {
            TextButton(onClick = { state.api.signOut(); state.stack.clear(); state.stack.add(Screen.Shop) }) { Text("Sign out", color = Ink) }
        }
        val b = bag
        when {
            b == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Accent) }
            b.lines.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("Your bag is empty.", color = Ink) }
            else -> {
                LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    items(b.lines, key = { it.id }) { line ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            ProductPhoto(state, line.product?.imageFor(line.colour), Modifier.width(72.dp).aspectRatio(0.8f))
                            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                                Text(line.product?.name ?: "Unavailable", color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text("${line.colour} · ${line.size} · Qty ${line.quantity}", fontSize = 13.sp, color = Color(0xFF7A6A5E))
                                line.product?.let { Text(formatInr(it.price * line.quantity), fontWeight = FontWeight.SemiBold, color = Ink) }
                            }
                            TextButton(onClick = {
                                scope.launch {
                                    bag = try { state.api.removeFromBag(line.id) } catch (e: ApiException) { snackbar.showSnackbar(e.message ?: "Couldn't remove it."); bag }
                                }
                            }) { Text("Remove", color = Sale) }
                        }
                        HorizontalDivider(Modifier.padding(top = 12.dp), color = Color(0x14000000))
                    }
                }
                Column(Modifier.padding(16.dp).border(BorderStroke(1.dp, Color(0x14000000)), RoundedCornerShape(14.dp)).padding(16.dp)) {
                    TotalRow("Subtotal", formatInr(b.subtotal))
                    TotalRow("Delivery", if (b.deliveryFee == 0) "Free" else formatInr(b.deliveryFee))
                    TotalRow("Total", formatInr(b.total), bold = true)
                    Text("Checkout and payment are on xpresecom web for now.", fontSize = 12.sp, color = Color(0xFF7A6A5E), modifier = Modifier.padding(top = 8.dp))
                }
            }
        }
    }
}

@Composable
private fun TotalRow(label: String, value: String, bold: Boolean = false) {
    Row(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
        Text(label, Modifier.weight(1f), color = Ink, fontWeight = if (bold) FontWeight.SemiBold else FontWeight.Normal)
        Text(value, color = Ink, fontWeight = if (bold) FontWeight.SemiBold else FontWeight.Normal)
    }
}

internal fun parseHex(hex: String): Color {
    val v = hex.removePrefix("#").toLongOrNull(16) ?: return Color.Gray
    return Color(0xFF000000 or v)
}
