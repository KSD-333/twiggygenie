import { formatAllergy } from './format'
import type { BlockedReason, Dish, UserProfile } from './types'

export function getBlockedReason(
  dish: Dish,
  profile: UserProfile
): BlockedReason | null {
  const allergen = dish.allergens.find((item) =>
    profile.allergens.includes(item)
  )

  if (allergen) {
    return {
      kind: 'allergen',
      allergen,
      reason: `Contains ${formatAllergy(allergen)} — your profile lists a ${formatAllergy(allergen)} allergy.`,
    }
  }

  if (profile.diet === 'jain' && !dish.jain) {
    return {
      kind: 'diet',
      diet: 'jain',
      reason:
        'Not Jain — usually cooked with onion, garlic or root vegetables.',
    }
  }

  if (profile.diet === 'veg' && dish.diet !== 'veg') {
    return {
      kind: 'diet',
      diet: 'veg',
      reason:
        dish.diet === 'egg'
          ? 'Contains egg — your profile is vegetarian.'
          : 'Contains meat — your profile is vegetarian.',
    }
  }

  if (profile.diet === 'eggetarian' && dish.diet === 'nonveg') {
    return {
      kind: 'diet',
      diet: 'eggetarian',
      reason: 'Contains meat — your profile is eggetarian.',
    }
  }

  return null
}
