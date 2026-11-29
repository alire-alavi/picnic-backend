import { Field, ID, ObjectType, registerEnumType } from '@nestjs/graphql'
import { ProcurementAction, ProcurementScope } from '@prisma/client'

registerEnumType(ProcurementScope, { name: 'ProcurementScope' })
registerEnumType(ProcurementAction, { name: 'ProcurementAction' })

@ObjectType()
export class ProcurementTool {
  @Field(() => ID)
  id: string

  @Field()
  name: string

  @Field(() => [ProcurementScope])
  scopes: ProcurementScope[]

  @Field()
  createdAt: Date

  @Field()
  expiresAt: Date

  @Field(() => Date, { nullable: true })
  revokedAt: Date | null
}

@ObjectType()
export class ProcurementGrant {
  @Field(() => ProcurementTool)
  tool: ProcurementTool

  @Field({ description: 'Bearer token shown only when access is granted.' })
  token: string
}

@ObjectType()
export class ProcurementActivity {
  @Field(() => ID)
  id: string

  @Field(() => ProcurementTool)
  tool: ProcurementTool

  @Field(() => ProcurementAction)
  action: ProcurementAction

  @Field(() => ID)
  orderId: string

  @Field()
  createdAt: Date
}
