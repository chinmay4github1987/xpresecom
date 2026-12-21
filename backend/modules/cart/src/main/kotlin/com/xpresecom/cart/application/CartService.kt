package com.xpresecom.cart.application

import com.xpresecom.cart.api.CartApi
import com.xpresecom.cart.api.CartLine
import com.xpresecom.cart.api.DeliveryPricing
import com.xpresecom.cart.domain.CartItem
import com.xpresecom.cart.infrastructure.CartItemRepository
import com.xpresecom.catalog.api.CatalogApi
import com.xpresecom.catalog.api.ProductView
import com.xpresecom.platform.DomainException
import com.xpresecom.platform.FieldValidationException
import com.xpresecom.platform.Ids
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

class CartItemNotFoundException : DomainException(HttpStatus.NOT_FOUND, "Not found", "That item isn't in your bag.")
class CartFullException : DomainException(HttpStatus.CONFLICT, "Bag is full", "Your bag can hold up to ${CartService.MAX_LINES} different items.")

/** A bag line priced from the live catalog. `problem` is set when the line can't be bought as it stands. */
data class CartLineView(
    val id: UUID,
    val productId: UUID,
    val product: ProductView?,
    val colour: String,
    val size: String,
    val quantity: Int,
    val lineTotal: Int,
    val problem: String?,
)

data class CartView(
    val lines: List<CartLineView>,
    val itemCount: Int,
    val subtotal: Int,
    val mrpTotal: Int,
    val deliveryFee: Int,
    val total: Int,
    val freeDeliveryFrom: Int,
    /** False while any line has a problem; checkout refuses such a bag. */
    val ready: Boolean,
)

@Service
class CartService(
    private val items: CartItemRepository,
    private val catalog: CatalogApi,
    private val clock: Clock,
) : CartApi {

    @Transactional(readOnly = true)
    fun view(userId: UUID): CartView = render(items.findByUserIdOrderByCreatedAt(userId))

    /** Adds to the bag, or raises the quantity if that product, colour and size is already there. */
    @Transactional
    fun add(userId: UUID, productId: UUID, colour: String, size: String, quantity: Int): CartView {
        if (quantity !in 1..MAX_QUANTITY) throw FieldValidationException(mapOf("quantity" to "Choose 1 to $MAX_QUANTITY."))
        val product = catalog.findActive(listOf(productId)).firstOrNull()
            ?: throw FieldValidationException(mapOf("productId" to "This product isn't available."))
        val errors = linkedMapOf<String, String>()
        if (size !in product.sizes) errors["size"] = "Choose one of: ${product.sizes.joinToString()}."
        if (product.colours.none { it.name == colour }) errors["colour"] = "Choose one of: ${product.colours.joinToString { it.name }}."
        if (errors.isNotEmpty()) throw FieldValidationException(errors)

        val now = clock.instant()
        val existing = items.findByUserIdAndProductIdAndColourAndSize(userId, productId, colour, size)
        if (existing != null) {
            existing.quantity = minOf(MAX_QUANTITY, existing.quantity + quantity)
            existing.updatedAt = now
        } else {
            if (items.countByUserId(userId) >= MAX_LINES) throw CartFullException()
            items.save(CartItem(Ids.uuidV7(clock), userId, productId, colour, size, quantity, now, now))
        }
        return view(userId)
    }

    @Transactional
    fun setQuantity(userId: UUID, itemId: UUID, quantity: Int): CartView {
        if (quantity !in 1..MAX_QUANTITY) throw FieldValidationException(mapOf("quantity" to "Choose 1 to $MAX_QUANTITY."))
        val item = items.findById(itemId).filter { it.userId == userId }.orElseThrow { CartItemNotFoundException() }
        item.quantity = quantity
        item.updatedAt = clock.instant()
        return view(userId)
    }

    @Transactional
    fun remove(userId: UUID, itemId: UUID): CartView {
        val item = items.findById(itemId).filter { it.userId == userId }.orElseThrow { CartItemNotFoundException() }
        items.delete(item)
        items.flush()
        return view(userId)
    }

    @Transactional(readOnly = true)
    override fun lines(userId: UUID): List<CartLine> =
        items.findByUserIdOrderByCreatedAt(userId).map { CartLine(it.productId, it.colour, it.size, it.quantity) }

    @Transactional
    override fun clear(userId: UUID) {
        items.deleteAllForUser(userId)
    }

    private fun render(list: List<CartItem>): CartView {
        val products = if (list.isEmpty()) emptyMap() else catalog.findActive(list.map { it.productId }.distinct()).associateBy { it.id }
        val lines = list.map { item ->
            val product = products[item.productId]
            val problem = when {
                product == null -> "No longer available. Remove it to continue."
                item.size !in product.sizes -> "Size ${item.size} is no longer offered."
                product.colours.none { it.name == item.colour } -> "${item.colour} is no longer offered."
                else -> null
            }
            CartLineView(item.id, item.productId, product, item.colour, item.size, item.quantity,
                if (problem == null) product!!.price * item.quantity else 0, problem)
        }
        val buyable = lines.filter { it.problem == null }
        val subtotal = buyable.sumOf { it.lineTotal }
        val fee = DeliveryPricing.fee(subtotal)
        return CartView(
            lines = lines,
            itemCount = lines.sumOf { it.quantity },
            subtotal = subtotal,
            mrpTotal = buyable.sumOf { it.product!!.mrp * it.quantity },
            deliveryFee = fee,
            total = subtotal + fee,
            freeDeliveryFrom = DeliveryPricing.FREE_DELIVERY_FROM,
            ready = lines.isNotEmpty() && lines.all { it.problem == null },
        )
    }

    companion object {
        const val MAX_QUANTITY = 10
        const val MAX_LINES = 30
    }
}
