import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UseGuards,
} from '@nestjs/common'
import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql'
import {
  ProcurementAction,
  ProcurementScope,
  SellingMode,
} from '@prisma/client'
import { GqlAuthGuard } from '../auth/gql-auth.guard'
import {
  BuyerContext,
  getBuyerActor,
  ProcurementGuard,
  ProcurementPermission,
} from '../procurement/procurement.guard'
import { ProcurementService } from '../procurement/procurement.service'
import {
  ResolveGuestCartInput,
  SetCartVariantInput,
  ShoppingCart,
} from './cart.model'
import { ShoppingCartService } from './shopping-cart.service'

type CartRequest = Partial<BuyerContext['req']>

@Injectable()
export class CartAccessGuard extends ProcurementGuard {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.getRequest(context).headers.authorization) return true
    return super.canActivate(context)
  }
}

@Resolver()
export class ShoppingCartResolver {
  constructor(
    private readonly carts: ShoppingCartService,
    private readonly procurement: ProcurementService,
  ) {}

  @Query(() => ShoppingCart, { nullable: true })
  @UseGuards(CartAccessGuard)
  @ProcurementPermission(ProcurementScope.CART_READ)
  cart(
    @Context('req') req: CartRequest,
    @Args('mode', { type: () => SellingMode }) mode: SellingMode,
    @Args('guestToken', {
      nullable: true,
      description: 'The guest credential used to create the cart.',
    })
    guestToken?: string,
  ) {
    if (req.procurementActor && guestToken != null) {
      throw new ForbiddenException(
        'Procurement tools can access their buyer’s carts only',
      )
    }
    return this.carts.get(
      mode,
      req.procurementActor?.userId ?? req.user?.userId,
      guestToken,
    )
  }

  @Mutation(() => ShoppingCart)
  @UseGuards(CartAccessGuard)
  @ProcurementPermission(ProcurementScope.CART_WRITE)
  setCartVariant(
    @Context('req') req: CartRequest,
    @Args('input') input: SetCartVariantInput,
  ) {
    if (!req.procurementActor) return this.carts.set(input, req.user?.userId)
    if (input.guestToken != null) {
      throw new ForbiddenException(
        'Procurement tools can access their buyer’s carts only',
      )
    }
    const { toolId, userId } = req.procurementActor
    const action =
      input.quantity === 0
        ? ProcurementAction.REMOVE_CART_ITEM
        : ProcurementAction.ADD_CART_ITEM
    return this.procurement.recordOrderChange(
      userId,
      toolId,
      ProcurementScope.CART_WRITE,
      action,
      async (tx) => {
        const value = await this.carts.set(input, userId, tx)
        return { orderId: value.id, value }
      },
    )
  }

  @Mutation(() => ShoppingCart, { nullable: true })
  @UseGuards(GqlAuthGuard)
  resolveGuestCart(
    @Context('req') req: BuyerContext['req'],
    @Args('input') input: ResolveGuestCartInput,
  ) {
    return this.carts.resolveGuest(getBuyerActor(req).userId, input)
  }
}
